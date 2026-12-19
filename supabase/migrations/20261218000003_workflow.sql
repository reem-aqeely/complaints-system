-- =====================================================================
-- 03 Workflow — the business rules of the complaint lifecycle
--
--  submitted ──accept──▶ in_study ──recommend──▶ pending_committee ──decide──▶ in_execution ──close──▶ closed
--      │  ▲                 ▲                              │                      (no actions) ─────────▶ closed
--   return │ resubmit       └──────── committee returns ───┘
--      ▼  │
--   returned            submitted ──reject──▶ rejected
--
-- Every function: checks the caller's role, locks the complaint, checks
-- the current status, applies the change, writes an audit event and
-- sends notifications. Errors are raised as stable codes that the UI
-- translates (e.g. PROVIDER_FIRST, OPEN_REQUESTS).
-- =====================================================================

-- ---------------------------------------------------------------------
-- Internal helpers (not callable by clients)
-- ---------------------------------------------------------------------
create or replace function public._log(
  p_cid uuid, p_type text, p_from public.complaint_status, p_to public.complaint_status,
  p_note text, p_vis public.visibility_level, p_meta jsonb default '{}'::jsonb)
returns void language sql security definer set search_path = public as $$
  insert into public.complaint_events (complaint_id, actor_id, actor_role, event_type, from_status, to_status, note, visibility, meta)
  values (p_cid, auth.uid(), public.my_role(), p_type, p_from, p_to, nullif(trim(p_note), ''), p_vis, coalesce(p_meta, '{}'::jsonb));
$$;

create or replace function public._notify(p_user uuid, p_cid uuid, p_type text, p_meta jsonb)
returns void language sql security definer set search_path = public as $$
  insert into public.notifications (user_id, complaint_id, type, meta)
  select p_user, p_cid, p_type, coalesce(p_meta, '{}'::jsonb) where p_user is not null;
$$;

-- Notify every active user matching a role (optionally filtered by team/provider/department)
create or replace function public._notify_role(
  p_role public.user_role, p_cid uuid, p_type text, p_meta jsonb,
  p_team uuid default null, p_provider uuid default null, p_department uuid default null)
returns void language sql security definer set search_path = public as $$
  insert into public.notifications (user_id, complaint_id, type, meta)
  select id, p_cid, p_type, coalesce(p_meta, '{}'::jsonb)
  from public.profiles
  where role = p_role and is_active
    and (p_team       is null or team_id       = p_team)
    and (p_provider   is null or provider_id   = p_provider)
    and (p_department is null or department_id = p_department);
$$;

-- Lock and return a complaint, or fail
create or replace function public._get_complaint(p_cid uuid)
returns public.complaints language plpgsql security definer set search_path = public as $$
declare c public.complaints;
begin
  select * into c from public.complaints where id = p_cid for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  return c;
end $$;

-- May the caller work on (study) this complaint?
create or replace function public._can_work(c public.complaints)
returns boolean language sql stable security definer set search_path = public as $$
  select public.my_role() in ('supervisor', 'admin')
      or (public.my_role() = 'researcher'
          and (c.assigned_to = auth.uid() or c.team_id = (public.my_profile()).team_id));
$$;

create or replace function public._require_status(c public.complaints, variadic allowed public.complaint_status[])
returns void language plpgsql as $$
begin
  if not (c.status = any(allowed)) then
    raise exception 'INVALID_STATUS' using detail = c.status::text;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 1) Beneficiary submits a complaint (with completeness validation)
-- ---------------------------------------------------------------------
create or replace function public.submit_complaint(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  me   public.profiles := public.my_profile();
  cat  public.complaint_categories;
  prov public.service_providers;
  dup  text;
  c    public.complaints;
begin
  if me.id is null or me.role <> 'beneficiary' then raise exception 'FORBIDDEN'; end if;
  if me.full_name is null or me.beneficiary_type is null then raise exception 'PROFILE_INCOMPLETE'; end if;

  select * into prov from public.service_providers where id = (p->>'provider_id')::uuid and is_active;
  if not found then raise exception 'INVALID_PROVIDER'; end if;
  select * into cat from public.complaint_categories where id = (p->>'category_id')::uuid and is_active;
  if not found then raise exception 'INVALID_CATEGORY'; end if;

  if length(coalesce(trim(p->>'title'), '')) < 5        then raise exception 'TITLE_REQUIRED'; end if;
  if length(coalesce(trim(p->>'description'), '')) < 30 then raise exception 'DESCRIPTION_TOO_SHORT'; end if;
  -- Business rule: the complainant must have contacted the provider first
  if not coalesce((p->>'contacted_provider')::boolean, false) then raise exception 'PROVIDER_FIRST'; end if;
  if coalesce(trim(p->>'provider_ticket_no'), '') = ''        then raise exception 'PROVIDER_TICKET_REQUIRED'; end if;
  if nullif(p->>'incident_date', '') is not null and (p->>'incident_date')::date > current_date then
    raise exception 'INCIDENT_DATE_FUTURE';
  end if;

  -- Business rule: one open complaint per provider + category per complainant
  select ref_no into dup from public.complaints
  where complainant_id = me.id and provider_id = prov.id and category_id = cat.id
    and status not in ('closed', 'rejected')
  limit 1;
  if dup is not null then raise exception 'DUPLICATE_OPEN' using detail = dup; end if;

  insert into public.complaints (
    ref_no, complainant_id, provider_id, category_id, title, description, service_number,
    incident_date, contacted_provider, provider_ticket_no, provider_response, expected_resolution,
    team_id, sla_due_at)
  values (
    'CMP-' || to_char(now() at time zone 'Asia/Riyadh', 'YY') || '-' || lpad(nextval('public.complaint_ref_seq')::text, 6, '0'),
    me.id, prov.id, cat.id, trim(p->>'title'), trim(p->>'description'), nullif(trim(p->>'service_number'), ''),
    nullif(p->>'incident_date', '')::date, true, trim(p->>'provider_ticket_no'),
    nullif(trim(p->>'provider_response'), ''), nullif(trim(p->>'expected_resolution'), ''),
    cat.default_team_id, now() + make_interval(days => cat.sla_days))
  returning * into c;

  perform public._log(c.id, 'submitted', null, 'submitted', null, 'public');
  perform public._notify(me.id, c.id, 'complaint_received', jsonb_build_object('ref_no', c.ref_no));
  perform public._notify_role('supervisor', c.id, 'new_complaint', jsonb_build_object('ref_no', c.ref_no));

  return jsonb_build_object('id', c.id, 'ref_no', c.ref_no);
end $$;

-- 1b) Complainant completes a returned complaint and resubmits it
create or replace function public.resubmit_complaint(p_cid uuid, p jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  c   public.complaints := public._get_complaint(p_cid);
  cat public.complaint_categories;
begin
  if c.complainant_id is distinct from auth.uid() then raise exception 'FORBIDDEN'; end if;
  perform public._require_status(c, 'returned');
  if length(coalesce(trim(coalesce(p->>'description', c.description)), '')) < 30 then raise exception 'DESCRIPTION_TOO_SHORT'; end if;

  select * into cat from public.complaint_categories where id = c.category_id;
  update public.complaints set
    title               = coalesce(nullif(trim(p->>'title'), ''), title),
    description         = coalesce(nullif(trim(p->>'description'), ''), description),
    service_number      = coalesce(nullif(trim(p->>'service_number'), ''), service_number),
    provider_ticket_no  = coalesce(nullif(trim(p->>'provider_ticket_no'), ''), provider_ticket_no),
    provider_response   = coalesce(nullif(trim(p->>'provider_response'), ''), provider_response),
    expected_resolution = coalesce(nullif(trim(p->>'expected_resolution'), ''), expected_resolution),
    status              = 'submitted',
    resubmitted_count   = resubmitted_count + 1,
    sla_due_at          = now() + make_interval(days => cat.sla_days),   -- SLA restarts on resubmission
    escalated_at        = null
  where id = c.id;

  perform public._log(c.id, 'resubmitted', 'returned', 'submitted', p->>'note', 'public');
  perform public._notify_role('supervisor', c.id, 'complaint_resubmitted', jsonb_build_object('ref_no', c.ref_no));
end $$;

-- ---------------------------------------------------------------------
-- 2) Supervisor screens: accept (and distribute), return or reject
-- ---------------------------------------------------------------------
create or replace function public.screen_complaint(
  p_cid uuid, p_decision text, p_note text default null,
  p_team_id uuid default null, p_assignee uuid default null,
  p_priority public.complaint_priority default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  c        public.complaints := public._get_complaint(p_cid);
  v_team   uuid;
  v_user   uuid;
  v_auto   boolean := false;
  v_meta   jsonb;
begin
  if public.my_role() not in ('supervisor', 'admin') then raise exception 'FORBIDDEN'; end if;
  perform public._require_status(c, 'submitted');
  v_meta := jsonb_build_object('ref_no', c.ref_no);

  if p_decision = 'accept' then
    v_team := coalesce(p_team_id, c.team_id);
    if v_team is null then raise exception 'TEAM_REQUIRED'; end if;

    if p_assignee is null then
      -- Automatic distribution: least-loaded active researcher of the team
      select p.id into v_user
      from public.profiles p
      left join public.complaints x
        on x.assigned_to = p.id and x.status in ('in_study', 'pending_committee', 'in_execution')
      where p.role = 'researcher' and p.is_active and p.team_id = v_team
      group by p.id
      order by count(x.id), random()
      limit 1;
      if v_user is null then raise exception 'NO_RESEARCHER_IN_TEAM'; end if;
      v_auto := true;
    else
      if not exists (select 1 from public.profiles where id = p_assignee and role = 'researcher' and is_active and team_id = v_team) then
        raise exception 'INVALID_ASSIGNEE';
      end if;
      v_user := p_assignee;
    end if;

    update public.complaints
       set status = 'in_study', team_id = v_team, assigned_to = v_user, priority = coalesce(p_priority, priority)
     where id = c.id;

    perform public._log(c.id, 'accepted', 'submitted', 'in_study', null, 'public');
    perform public._log(c.id, 'assigned', null, null, p_note, 'internal',
      jsonb_build_object('assignee', v_user, 'team', v_team, 'auto', v_auto));
    perform public._notify(c.complainant_id, c.id, 'complaint_accepted', v_meta);
    perform public._notify(v_user, c.id, 'complaint_assigned', v_meta);

  elsif p_decision in ('return', 'reject') then
    if coalesce(trim(p_note), '') = '' then raise exception 'NOTE_REQUIRED'; end if;
    if p_decision = 'return' then
      update public.complaints set status = 'returned' where id = c.id;
      perform public._log(c.id, 'returned', 'submitted', 'returned', p_note, 'public');
      perform public._notify(c.complainant_id, c.id, 'complaint_returned', v_meta);
    else
      update public.complaints set status = 'rejected', closed_at = now() where id = c.id;
      perform public._log(c.id, 'rejected', 'submitted', 'rejected', p_note, 'public');
      perform public._notify(c.complainant_id, c.id, 'complaint_rejected', v_meta);
    end if;
  else
    raise exception 'INVALID_DECISION';
  end if;
end $$;

-- 2b) Supervisor re-distributes a complaint to another team / researcher
create or replace function public.reassign_complaint(
  p_cid uuid, p_team_id uuid, p_assignee uuid, p_note text default null,
  p_priority public.complaint_priority default null)
returns void language plpgsql security definer set search_path = public as $$
declare c public.complaints := public._get_complaint(p_cid);
begin
  if public.my_role() not in ('supervisor', 'admin') then raise exception 'FORBIDDEN'; end if;
  perform public._require_status(c, 'in_study', 'pending_committee', 'in_execution');
  if not exists (select 1 from public.profiles where id = p_assignee and role = 'researcher' and is_active and team_id = p_team_id) then
    raise exception 'INVALID_ASSIGNEE';
  end if;
  update public.complaints
     set team_id = p_team_id, assigned_to = p_assignee, priority = coalesce(p_priority, priority)
   where id = c.id;
  perform public._log(c.id, 'reassigned', null, null, p_note, 'internal',
    jsonb_build_object('assignee', p_assignee, 'team', p_team_id, 'previous', c.assigned_to));
  perform public._notify(p_assignee, c.id, 'complaint_assigned', jsonb_build_object('ref_no', c.ref_no));
end $$;

-- ---------------------------------------------------------------------
-- 3) Study: requests for information / clarification and internal notes
-- ---------------------------------------------------------------------
create or replace function public.request_info(
  p_cid uuid, p_target public.request_target, p_question text,
  p_department_id uuid default null, p_due_days integer default 5)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  c    public.complaints := public._get_complaint(p_cid);
  v_id uuid;
  v_meta jsonb;
begin
  if not public._can_work(c) then raise exception 'FORBIDDEN'; end if;
  perform public._require_status(c, 'in_study');
  if length(coalesce(trim(p_question), '')) < 10 then raise exception 'QUESTION_TOO_SHORT'; end if;
  if p_due_days not between 1 and 30 then raise exception 'INVALID_DUE_DAYS'; end if;
  if p_target = 'department' and not exists (select 1 from public.departments where id = p_department_id and is_active) then
    raise exception 'INVALID_DEPARTMENT';
  end if;

  insert into public.info_requests (complaint_id, target, target_provider_id, target_department_id, question, requested_by, due_at)
  values (c.id, p_target,
          case when p_target = 'provider' then c.provider_id end,
          case when p_target = 'department' then p_department_id end,
          trim(p_question), auth.uid(), now() + make_interval(days => p_due_days))
  returning id into v_id;

  v_meta := jsonb_build_object('ref_no', c.ref_no, 'request_id', v_id, 'target', p_target);
  perform public._log(c.id, 'info_requested', null, null, p_question,
    case when p_target = 'complainant' then 'public' else 'internal' end::public.visibility_level, v_meta);

  if p_target = 'complainant' then
    perform public._notify(c.complainant_id, c.id, 'info_requested', v_meta);
  elsif p_target = 'provider' then
    perform public._notify_role('provider', c.id, 'info_requested', v_meta, null, c.provider_id, null);
  else
    perform public._notify_role('department', c.id, 'info_requested', v_meta, null, null, p_department_id);
  end if;
  return v_id;
end $$;

create or replace function public.respond_info_request(p_rid uuid, p_response text)
returns void language plpgsql security definer set search_path = public as $$
declare
  r  public.info_requests;
  c  public.complaints;
  me public.profiles := public.my_profile();
begin
  select * into r from public.info_requests where id = p_rid for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if r.status <> 'open' then raise exception 'REQUEST_CLOSED'; end if;
  select * into c from public.complaints where id = r.complaint_id;

  if not (
       (r.target = 'complainant' and c.complainant_id = me.id)
    or (r.target = 'provider'    and me.role = 'provider'   and me.provider_id   = r.target_provider_id)
    or (r.target = 'department'  and me.role = 'department' and me.department_id = r.target_department_id)
  ) then
    raise exception 'FORBIDDEN';
  end if;
  if length(coalesce(trim(p_response), '')) < 2 then raise exception 'RESPONSE_REQUIRED'; end if;

  update public.info_requests
     set response = trim(p_response), status = 'answered', responded_by = me.id, responded_at = now()
   where id = r.id;

  perform public._log(c.id, 'info_responded', null, null, p_response,
    case when r.target = 'complainant' then 'public' else 'internal' end::public.visibility_level,
    jsonb_build_object('request_id', r.id, 'target', r.target));
  perform public._notify(r.requested_by, c.id, 'info_responded',
    jsonb_build_object('ref_no', c.ref_no, 'target', r.target));
end $$;

create or replace function public.cancel_info_request(p_rid uuid, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  r public.info_requests;
  c public.complaints;
begin
  select * into r from public.info_requests where id = p_rid for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if r.status <> 'open' then raise exception 'REQUEST_CLOSED'; end if;
  select * into c from public.complaints where id = r.complaint_id;
  if not public._can_work(c) then raise exception 'FORBIDDEN'; end if;
  update public.info_requests set status = 'cancelled' where id = r.id;
  perform public._log(c.id, 'info_cancelled', null, null, p_note, 'internal', jsonb_build_object('request_id', r.id));
end $$;

create or replace function public.add_note(p_cid uuid, p_note text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.can_view_internal(p_cid) then raise exception 'FORBIDDEN'; end if;
  if length(coalesce(trim(p_note), '')) < 2 then raise exception 'NOTE_REQUIRED'; end if;
  perform public._log(p_cid, 'note', null, null, p_note, 'internal');
end $$;

-- ---------------------------------------------------------------------
-- 4) Researcher submits study results & recommendation to the committee
-- ---------------------------------------------------------------------
create or replace function public.submit_recommendation(p_cid uuid, p jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  c public.complaints := public._get_complaint(p_cid);
  v_version integer;
begin
  if not public._can_work(c) then raise exception 'FORBIDDEN'; end if;
  perform public._require_status(c, 'in_study');
  -- Governance rule: all requests must be answered or cancelled first
  if exists (select 1 from public.info_requests where complaint_id = c.id and status = 'open') then
    raise exception 'OPEN_REQUESTS';
  end if;
  if length(coalesce(trim(p->>'study_summary'), '')) < 10
     or length(coalesce(trim(p->>'findings'), '')) < 10
     or length(coalesce(trim(p->>'recommendation'), '')) < 10 then
    raise exception 'RECOMMENDATION_INCOMPLETE';
  end if;

  select coalesce(max(version), 0) + 1 into v_version from public.recommendations where complaint_id = c.id;
  insert into public.recommendations (complaint_id, version, study_summary, findings, recommendation,
                                      proposed_outcome, proposed_actions, submitted_by)
  values (c.id, v_version, trim(p->>'study_summary'), trim(p->>'findings'), trim(p->>'recommendation'),
          (p->>'proposed_outcome')::public.decision_outcome, coalesce(p->'proposed_actions', '[]'::jsonb), auth.uid());

  update public.complaints set status = 'pending_committee' where id = c.id;
  perform public._log(c.id, 'recommendation_submitted', 'in_study', 'pending_committee', null, 'internal',
    jsonb_build_object('version', v_version, 'proposed_outcome', p->>'proposed_outcome'));
  perform public._log(c.id, 'under_committee_review', null, null, null, 'public');
  perform public._notify_role('committee', c.id, 'recommendation_pending', jsonb_build_object('ref_no', c.ref_no));
end $$;

-- ---------------------------------------------------------------------
-- 5) Committee issues the final decision (or returns for more study)
-- p = { action: 'decide'|'return', outcome, decision_text, note,
--       actions: [{assignee_type, department_id, description, due_date}] }
-- ---------------------------------------------------------------------
create or replace function public.committee_decide(p_cid uuid, p jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  c      public.complaints := public._get_complaint(p_cid);
  v_dec  uuid;
  a      jsonb;
  n      integer := 0;
  v_meta jsonb;
  v_dept uuid;
begin
  if public.my_role() not in ('committee', 'admin') then raise exception 'FORBIDDEN'; end if;
  perform public._require_status(c, 'pending_committee');
  v_meta := jsonb_build_object('ref_no', c.ref_no);

  if p->>'action' = 'return' then
    if coalesce(trim(p->>'note'), '') = '' then raise exception 'NOTE_REQUIRED'; end if;
    update public.recommendations set committee_note = trim(p->>'note')
     where complaint_id = c.id and version = (select max(version) from public.recommendations where complaint_id = c.id);
    update public.complaints set status = 'in_study' where id = c.id;
    perform public._log(c.id, 'committee_returned', 'pending_committee', 'in_study', p->>'note', 'internal');
    perform public._notify(c.assigned_to, c.id, 'recommendation_returned', v_meta);
    return;
  end if;

  if p->>'action' <> 'decide' then raise exception 'INVALID_DECISION'; end if;
  if coalesce(p->>'outcome', '') = '' or length(coalesce(trim(p->>'decision_text'), '')) < 10 then
    raise exception 'DECISION_INCOMPLETE';
  end if;

  insert into public.decisions (complaint_id, outcome, decision_text, decided_by)
  values (c.id, (p->>'outcome')::public.decision_outcome, trim(p->>'decision_text'), auth.uid())
  returning id into v_dec;

  for a in select * from jsonb_array_elements(coalesce(p->'actions', '[]'::jsonb)) loop
    if length(coalesce(trim(a->>'description'), '')) < 5 then raise exception 'ACTION_INCOMPLETE'; end if;
    if nullif(a->>'due_date', '') is null or (a->>'due_date')::date < current_date then raise exception 'ACTION_DUE_INVALID'; end if;
    if a->>'assignee_type' = 'department' then
      v_dept := (a->>'department_id')::uuid;
      if not exists (select 1 from public.departments where id = v_dept) then raise exception 'INVALID_DEPARTMENT'; end if;
    elsif a->>'assignee_type' <> 'provider' then
      raise exception 'ACTION_INCOMPLETE';
    end if;
    insert into public.decision_actions (complaint_id, decision_id, assignee_type, provider_id, department_id, description, due_date)
    values (c.id, v_dec, a->>'assignee_type',
            case when a->>'assignee_type' = 'provider' then c.provider_id end,
            case when a->>'assignee_type' = 'department' then v_dept end,
            trim(a->>'description'), (a->>'due_date')::date);
    n := n + 1;
  end loop;

  if n = 0 then
    update public.complaints set status = 'closed', closed_at = now() where id = c.id;
    perform public._log(c.id, 'decision_issued', 'pending_committee', 'closed', p->>'decision_text', 'public',
      jsonb_build_object('outcome', p->>'outcome'));
  else
    update public.complaints set status = 'in_execution' where id = c.id;
    perform public._log(c.id, 'decision_issued', 'pending_committee', 'in_execution', p->>'decision_text', 'public',
      jsonb_build_object('outcome', p->>'outcome', 'actions', n));
  end if;

  -- Notify all parties of the decision
  perform public._notify(c.complainant_id, c.id, 'decision_issued', v_meta || jsonb_build_object('outcome', p->>'outcome'));
  perform public._notify(c.assigned_to,    c.id, 'decision_issued', v_meta || jsonb_build_object('outcome', p->>'outcome'));
  perform public._notify_role('provider', c.id, 'decision_issued', v_meta || jsonb_build_object('outcome', p->>'outcome'),
                              null, c.provider_id, null);
  for v_dept in select distinct department_id from public.decision_actions where decision_id = v_dec and department_id is not null loop
    perform public._notify_role('department', c.id, 'action_assigned', v_meta, null, null, v_dept);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 6) Follow-up of decision actions until closure
-- ---------------------------------------------------------------------
create or replace function public.complete_action(p_aid uuid, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare
  a  public.decision_actions;
  c  public.complaints;
  me public.profiles := public.my_profile();
begin
  select * into a from public.decision_actions where id = p_aid for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if a.status <> 'pending' then raise exception 'INVALID_STATUS' using detail = a.status::text; end if;
  if not ((me.role = 'provider'   and me.provider_id   = a.provider_id)
       or (me.role = 'department' and me.department_id = a.department_id)) then
    raise exception 'FORBIDDEN';
  end if;
  if length(coalesce(trim(p_note), '')) < 5 then raise exception 'NOTE_REQUIRED'; end if;

  update public.decision_actions
     set status = 'completed', completion_note = trim(p_note), completed_by = me.id, completed_at = now()
   where id = a.id;
  select * into c from public.complaints where id = a.complaint_id;
  perform public._log(c.id, 'action_completed', null, null, p_note, 'public',
    jsonb_build_object('action_id', a.id, 'description', a.description));
  perform public._notify(c.assigned_to, c.id, 'action_completed', jsonb_build_object('ref_no', c.ref_no));
end $$;

create or replace function public.verify_action(p_aid uuid, p_accept boolean, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  a public.decision_actions;
  c public.complaints;
begin
  select * into a from public.decision_actions where id = p_aid for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  select * into c from public.complaints where id = a.complaint_id;
  if not public._can_work(c) then raise exception 'FORBIDDEN'; end if;
  if a.status <> 'completed' then raise exception 'INVALID_STATUS' using detail = a.status::text; end if;

  if p_accept then
    update public.decision_actions set status = 'verified', verified_by = auth.uid(), verified_at = now() where id = a.id;
    perform public._log(c.id, 'action_verified', null, null, p_note, 'public',
      jsonb_build_object('action_id', a.id, 'description', a.description));
  else
    if coalesce(trim(p_note), '') = '' then raise exception 'NOTE_REQUIRED'; end if;
    update public.decision_actions set status = 'pending' where id = a.id;
    perform public._log(c.id, 'action_reopened', null, null, p_note, 'internal',
      jsonb_build_object('action_id', a.id, 'description', a.description));
    if a.assignee_type = 'provider' then
      perform public._notify_role('provider', c.id, 'action_reopened', jsonb_build_object('ref_no', c.ref_no), null, a.provider_id, null);
    else
      perform public._notify_role('department', c.id, 'action_reopened', jsonb_build_object('ref_no', c.ref_no), null, null, a.department_id);
    end if;
  end if;
end $$;

create or replace function public.close_complaint(p_cid uuid, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare c public.complaints := public._get_complaint(p_cid);
begin
  if not public._can_work(c) then raise exception 'FORBIDDEN'; end if;
  perform public._require_status(c, 'in_execution');
  if exists (select 1 from public.decision_actions where complaint_id = c.id and status <> 'verified') then
    raise exception 'ACTIONS_PENDING';
  end if;
  update public.complaints set status = 'closed', closed_at = now() where id = c.id;
  perform public._log(c.id, 'closed', 'in_execution', 'closed', p_note, 'public');
  perform public._notify(c.complainant_id, c.id, 'complaint_closed', jsonb_build_object('ref_no', c.ref_no));
  perform public._notify_role('provider', c.id, 'complaint_closed', jsonb_build_object('ref_no', c.ref_no), null, c.provider_id, null);
end $$;

-- 6b) Complainant rates the service after closure (measures outcome, not just delivery)
create or replace function public.rate_complaint(p_cid uuid, p_rating integer, p_comment text default null)
returns void language plpgsql security definer set search_path = public as $$
declare c public.complaints := public._get_complaint(p_cid);
begin
  if c.complainant_id is distinct from auth.uid() then raise exception 'FORBIDDEN'; end if;
  perform public._require_status(c, 'closed', 'rejected');
  if c.satisfaction_rating is not null then raise exception 'ALREADY_RATED'; end if;
  if p_rating not between 1 and 5 then raise exception 'INVALID_RATING'; end if;
  update public.complaints set satisfaction_rating = p_rating, satisfaction_comment = nullif(trim(p_comment), '') where id = c.id;
  perform public._log(c.id, 'rated', null, null, p_comment, 'internal', jsonb_build_object('rating', p_rating));
end $$;

-- ---------------------------------------------------------------------
-- 7) Automation: SLA escalation and overdue-request reminders
-- Runs hourly via pg_cron (if enabled) or on demand by a supervisor.
-- ---------------------------------------------------------------------
create or replace function public.escalate_overdue()
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r record;
  n_c integer := 0;
  n_r integer := 0;
begin
  if auth.uid() is not null and public.my_role() not in ('supervisor', 'admin') then raise exception 'FORBIDDEN'; end if;

  for r in
    update public.complaints set escalated_at = now(), priority = 'urgent'
     where status in ('submitted', 'in_study', 'pending_committee', 'in_execution')
       and sla_due_at < now() and escalated_at is null
    returning id, ref_no, assigned_to
  loop
    insert into public.complaint_events (complaint_id, actor_role, event_type, visibility, meta)
    values (r.id, null, 'sla_breached', 'internal', '{}'::jsonb);
    perform public._notify_role('supervisor', r.id, 'sla_breached', jsonb_build_object('ref_no', r.ref_no));
    perform public._notify(r.assigned_to, r.id, 'sla_breached', jsonb_build_object('ref_no', r.ref_no));
    n_c := n_c + 1;
  end loop;

  for r in
    update public.info_requests q set reminded_at = now()
      from public.complaints c
     where c.id = q.complaint_id and q.status = 'open' and q.due_at < now() and q.reminded_at is null
    returning q.id, q.complaint_id, q.target, q.target_provider_id, q.target_department_id, q.requested_by, c.ref_no, c.complainant_id
  loop
    if r.target = 'provider' then
      perform public._notify_role('provider', r.complaint_id, 'request_overdue', jsonb_build_object('ref_no', r.ref_no), null, r.target_provider_id, null);
    elsif r.target = 'department' then
      perform public._notify_role('department', r.complaint_id, 'request_overdue', jsonb_build_object('ref_no', r.ref_no), null, null, r.target_department_id);
    else
      perform public._notify(r.complainant_id, r.complaint_id, 'request_overdue', jsonb_build_object('ref_no', r.ref_no));
    end if;
    perform public._notify(r.requested_by, r.complaint_id, 'request_overdue', jsonb_build_object('ref_no', r.ref_no));
    n_r := n_r + 1;
  end loop;

  return jsonb_build_object('complaints_escalated', n_c, 'requests_reminded', n_r);
end $$;

-- ---------------------------------------------------------------------
-- 8) Insight: similar complaints & dashboard indicators
-- ---------------------------------------------------------------------
create or replace function public.similar_complaints(p_cid uuid)
returns table (id uuid, ref_no text, status public.complaint_status, submitted_at timestamptz, title text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.can_view_internal(p_cid) then raise exception 'FORBIDDEN'; end if;
  return query
    select x.id, x.ref_no, x.status, x.submitted_at, x.title
    from public.complaints x
    join public.complaints c on c.id = p_cid
    where x.id <> c.id and x.provider_id = c.provider_id and x.category_id = c.category_id
      and x.submitted_at > now() - interval '180 days'
    order by x.submitted_at desc
    limit 10;
end $$;

create or replace function public.dashboard_stats()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare result jsonb;
begin
  if public.my_role() not in ('supervisor', 'admin', 'committee') then raise exception 'FORBIDDEN'; end if;

  with open_c as (
    select * from public.complaints where status in ('submitted', 'returned', 'in_study', 'pending_committee', 'in_execution')
  ), closed_c as (
    select * from public.complaints where status = 'closed'
  )
  select jsonb_build_object(
    'total',      (select count(*) from public.complaints),
    'open',       (select count(*) from open_c),
    'overdue',    (select count(*) from open_c where sla_due_at < now() and status <> 'returned'),
    'awaiting_screening', (select count(*) from open_c where status = 'submitted'),
    'pending_committee',  (select count(*) from open_c where status = 'pending_committee'),
    'closed_30d', (select count(*) from closed_c where closed_at > now() - interval '30 days'),
    'avg_resolution_days', (select round(avg(extract(epoch from closed_at - submitted_at) / 86400)::numeric, 1) from closed_c),
    'sla_compliance', (select round(100.0 * count(*) filter (where closed_at <= sla_due_at) / nullif(count(*), 0), 0) from closed_c),
    'avg_rating',  (select round(avg(satisfaction_rating)::numeric, 1) from public.complaints where satisfaction_rating is not null),
    'ratings_count', (select count(*) from public.complaints where satisfaction_rating is not null),
    'by_status', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb)
                  from (select status, count(*) n from public.complaints group by status) s),
    'by_provider', (select coalesce(jsonb_agg(row_to_json(t) order by t.total desc), '[]'::jsonb) from (
        select sp.id, sp.name_ar, sp.name_en, count(c.id) total,
               count(c.id) filter (where c.status in ('submitted', 'returned', 'in_study', 'pending_committee', 'in_execution')) open
        from public.service_providers sp left join public.complaints c on c.provider_id = sp.id
        group by sp.id having count(c.id) > 0) t),
    'by_category', (select coalesce(jsonb_agg(row_to_json(t) order by t.total desc), '[]'::jsonb) from (
        select cc.id, cc.name_ar, cc.name_en, count(c.id) total
        from public.complaint_categories cc left join public.complaints c on c.category_id = cc.id
        group by cc.id having count(c.id) > 0) t),
    'monthly', (select coalesce(jsonb_agg(row_to_json(t) order by t.month), '[]'::jsonb) from (
        select to_char(m, 'YYYY-MM') as month,
               (select count(*) from public.complaints where date_trunc('month', submitted_at) = m) submitted,
               (select count(*) from public.complaints where status = 'closed' and date_trunc('month', closed_at) = m) closed
        from generate_series(date_trunc('month', now()) - interval '5 months', date_trunc('month', now()), interval '1 month') m) t),
    -- Recurring problems: same provider + category, 3+ complaints in 90 days
    'hotspots', (select coalesce(jsonb_agg(row_to_json(t) order by t.total desc), '[]'::jsonb) from (
        select sp.name_ar as provider_ar, sp.name_en as provider_en, cc.name_ar as category_ar, cc.name_en as category_en, count(*) total
        from public.complaints c
        join public.service_providers sp on sp.id = c.provider_id
        join public.complaint_categories cc on cc.id = c.category_id
        where c.submitted_at > now() - interval '90 days'
        group by sp.id, cc.id having count(*) >= 3
        order by count(*) desc limit 8) t),
    'workload', (select coalesce(jsonb_agg(row_to_json(t) order by t.open desc), '[]'::jsonb) from (
        select p.id, p.full_name, tm.name_ar as team_ar, tm.name_en as team_en,
               count(c.id) filter (where c.status in ('in_study', 'pending_committee', 'in_execution')) open,
               count(c.id) filter (where c.status in ('in_study', 'pending_committee', 'in_execution') and c.sla_due_at < now()) overdue
        from public.profiles p
        left join public.teams tm on tm.id = p.team_id
        left join public.complaints c on c.assigned_to = p.id
        where p.role = 'researcher' and p.is_active
        group by p.id, tm.id) t)
  ) into result;
  return result;
end $$;

-- ---------------------------------------------------------------------
-- 9) Administration
-- ---------------------------------------------------------------------
create or replace function public.admin_update_user(p_uid uuid, p jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare v_role public.user_role := coalesce(nullif(p->>'role', ''), 'beneficiary')::public.user_role;
begin
  if public.my_role() <> 'admin' then raise exception 'FORBIDDEN'; end if;
  if p_uid = auth.uid() and (v_role <> 'admin' or coalesce((p->>'is_active')::boolean, true) = false) then
    raise exception 'CANNOT_DEMOTE_SELF';
  end if;
  if v_role = 'researcher' and nullif(p->>'team_id', '') is null       then raise exception 'TEAM_REQUIRED'; end if;
  if v_role = 'provider'   and nullif(p->>'provider_id', '') is null   then raise exception 'PROVIDER_REQUIRED'; end if;
  if v_role = 'department' and nullif(p->>'department_id', '') is null then raise exception 'DEPARTMENT_REQUIRED'; end if;

  update public.profiles set
    role          = v_role,
    full_name     = coalesce(nullif(trim(p->>'full_name'), ''), full_name),
    team_id       = case when v_role = 'researcher' then nullif(p->>'team_id', '')::uuid end,
    provider_id   = case when v_role = 'provider'   then nullif(p->>'provider_id', '')::uuid end,
    department_id = case when v_role = 'department' then nullif(p->>'department_id', '')::uuid end,
    is_active     = coalesce((p->>'is_active')::boolean, is_active)
  where id = p_uid;
  if not found then raise exception 'NOT_FOUND'; end if;
end $$;

-- ---------------------------------------------------------------------
-- Function privileges
-- ---------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon, authenticated;

-- helpers used inside RLS policies
grant execute on function public.my_role(), public.my_profile(), public.can_view_complaint(uuid),
  public.can_view_internal(uuid), public.is_complainant(uuid) to anon, authenticated;

-- client-callable workflow API
grant execute on function
  public.submit_complaint(jsonb),
  public.resubmit_complaint(uuid, jsonb),
  public.screen_complaint(uuid, text, text, uuid, uuid, public.complaint_priority),
  public.reassign_complaint(uuid, uuid, uuid, text, public.complaint_priority),
  public.request_info(uuid, public.request_target, text, uuid, integer),
  public.respond_info_request(uuid, text),
  public.cancel_info_request(uuid, text),
  public.add_note(uuid, text),
  public.submit_recommendation(uuid, jsonb),
  public.committee_decide(uuid, jsonb),
  public.complete_action(uuid, text),
  public.verify_action(uuid, boolean, text),
  public.close_complaint(uuid, text),
  public.rate_complaint(uuid, integer, text),
  public.escalate_overdue(),
  public.similar_complaints(uuid),
  public.dashboard_stats(),
  public.admin_update_user(uuid, jsonb)
to authenticated;

-- Hourly SLA escalation, if the pg_cron extension is enabled (Dashboard → Database → Extensions)
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('escalate-overdue', '0 * * * *', 'select public.escalate_overdue()');
  end if;
end $$;

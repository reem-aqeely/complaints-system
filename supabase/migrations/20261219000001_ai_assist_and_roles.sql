-- =====================================================================
-- 2026-12-19
--  1) Separation of duties: only the case researcher submits the study
--     & recommendation (the supervisor can read it, not write it).
--  2) Similarity scoring for "similar complaints" (provider, category,
--     text overlap, time proximity) instead of a plain filter.
--  3) AI-assisted analysis: a privacy-safe case context for the
--     `ai-similar` Edge Function, and a cache of generated analyses.
--  4) Aggregate, non-personal statistics for the public landing page.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) Study & recommendation: researcher only
-- ---------------------------------------------------------------------
create or replace function public.submit_recommendation(p_cid uuid, p jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  c public.complaints := public._get_complaint(p_cid);
  v_version integer;
begin
  -- Separation of duties: the supervisor screens and distributes, the researcher studies
  if public.my_role() is distinct from 'researcher' then raise exception 'RESEARCHER_ONLY'; end if;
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
-- 2) Text similarity (bag of normalised words, Jaccard index)
-- ---------------------------------------------------------------------
-- Normalises Arabic spelling variants and the definite article so that
-- "الفاتورة" and "فاتوره" count as the same word.
create or replace function public._norm_tokens(t text)
returns text[] language sql immutable set search_path = public as $$
  select coalesce(array_agg(distinct w), '{}')
  from (
    select regexp_replace(w, '^(وال|بال|فال|كال|لل|ال)', '') as w
    from regexp_split_to_table(
      translate(regexp_replace(lower(coalesce(t, '')), '[ًٌٍَُِّْـ]', '', 'g'), 'أإآةىؤئ', 'اااهيوي'),
      '[\s[:punct:]،؛؟«»]+') as w
  ) x
  where length(w) >= 3
    and w not in ('علي', 'عن', 'الي', 'هذا', 'هذه', 'ذلك', 'كان', 'بعد', 'قبل', 'حتي', 'رغم', 'دون', 'منذ', 'عند',
                  'لكن', 'مع', 'غير', 'كل', 'تم', 'وقد', 'ولم', 'لم', 'بان', 'لان', 'وان', 'انه', 'انها', 'لها',
                  'فيه', 'فيها', 'وهو', 'وهي', 'كما', 'حيث', 'the', 'and', 'for', 'with', 'was', 'but',
                  'not', 'has', 'have', 'had', 'that', 'this', 'from', 'are', 'were', 'my', 'any')
$$;

create or replace function public._text_similarity(a text, b text)
returns numeric language sql immutable set search_path = public as $$
  with x as (select public._norm_tokens(a) as ta, public._norm_tokens(b) as tb)
  select case when cardinality(ta) = 0 or cardinality(tb) = 0 then 0
         else round((select count(*) from unnest(ta) u where u = any(tb))::numeric
                    / (select count(distinct v) from unnest(ta || tb) v), 4) end
  from x
$$;

-- Words of text a (as written) that also occur in text b after normalisation
create or replace function public._shared_terms(a text, b text, max_terms integer default 12)
returns jsonb language sql immutable set search_path = public as $$
  with nb as (select public._norm_tokens(b) as t),
  words as (
    select w, min(ord) as ord
    from regexp_split_to_table(regexp_replace(coalesce(a, ''), '[ًٌٍَُِّْـ]', '', 'g'), '[\s[:punct:]،؛؟«»]+')
         with ordinality as x(w, ord), nb
    where public._norm_tokens(w) && nb.t
    group by w
  )
  select coalesce(jsonb_agg(w order by ord), '[]') from (select w, ord from words order by ord limit max_terms) z
$$;

-- Weighted similarity between two complaints (0-100) and its components
create or replace function public._similarity(a public.complaints, b public.complaints)
returns jsonb language sql stable set search_path = public as $$
  with f as (
    select (a.provider_id = b.provider_id) as sp,
           (a.category_id = b.category_id) as sc,
           least(1, sqrt(public._text_similarity(a.title || ' ' || a.description, b.title || ' ' || b.description)) * 1.15) as ts,
           abs(extract(epoch from (a.submitted_at - b.submitted_at)) / 86400.0) as days_apart
  )
  select jsonb_build_object(
    'score', round(100 * (0.30 * sc::int + 0.20 * sp::int + 0.40 * ts + 0.10 * greatest(0, 1 - days_apart / 365)))::int,
    'text_score', round(100 * ts)::int,
    'same_provider', sp,
    'same_category', sc,
    'days_apart', round(days_apart)::int)
  from f
$$;

drop function if exists public.similar_complaints(uuid);
create function public.similar_complaints(p_cid uuid)
returns table (id uuid, ref_no text, status public.complaint_status, submitted_at timestamptz, title text,
               provider_id uuid, category_id uuid, team_id uuid, score integer, text_score integer,
               same_provider boolean, same_category boolean, outcome public.decision_outcome)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not public.can_view_internal(p_cid) then raise exception 'FORBIDDEN'; end if;
  return query
    with c as (select * from public.complaints where complaints.id = p_cid),
    scored as (
      select x.id, x.ref_no, x.status, x.submitted_at, x.title, x.provider_id, x.category_id, x.team_id,
             public._similarity(c, x) as s
      from public.complaints x, c
      where x.id <> c.id
        and (x.provider_id = c.provider_id or x.category_id = c.category_id)
        and abs(extract(epoch from (x.submitted_at - c.submitted_at))) < 365 * 86400
    )
    select s.id, s.ref_no, s.status, s.submitted_at, s.title, s.provider_id, s.category_id, s.team_id,
           (s.s->>'score')::int, (s.s->>'text_score')::int,
           (s.s->>'same_provider')::boolean, (s.s->>'same_category')::boolean, d.outcome
    from scored s
    left join public.decisions d on d.complaint_id = s.id
    where (s.s->>'score')::int >= 45
    order by (s.s->>'score')::int desc, s.submitted_at desc
    limit 8;
end $$;

-- ---------------------------------------------------------------------
-- 3) AI-assisted analysis
-- ---------------------------------------------------------------------
-- Recurring patterns for one provider (and one category of it)
create or replace function public._provider_pattern(p_provider uuid, p_category uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'provider_total_180', (select count(*) from public.complaints
                            where provider_id = p_provider and submitted_at > now() - interval '180 days'),
    'same_category_90', (select count(*) from public.complaints
                          where provider_id = p_provider and category_id = p_category and submitted_at > now() - interval '90 days'),
    'same_category_prev_90', (select count(*) from public.complaints
                               where provider_id = p_provider and category_id = p_category
                                 and submitted_at between now() - interval '180 days' and now() - interval '90 days'),
    'same_category_other_providers_90', (select count(*) from public.complaints
                               where provider_id <> p_provider and category_id = p_category and submitted_at > now() - interval '90 days'),
    'open_now', (select count(*) from public.complaints
                  where provider_id = p_provider and status in ('submitted', 'returned', 'in_study', 'pending_committee', 'in_execution')),
    'decided_365', (select count(*) from public.decisions d join public.complaints x on x.id = d.complaint_id
                     where x.provider_id = p_provider and d.decided_at > now() - interval '365 days'),
    'upheld_rate', (select round(100.0 * count(*) filter (where d.outcome in ('upheld', 'partially_upheld')) / nullif(count(*), 0))
                     from public.decisions d join public.complaints x on x.id = d.complaint_id
                     where x.provider_id = p_provider and d.decided_at > now() - interval '365 days'),
    'avg_days_to_close', (select round(avg(extract(epoch from (closed_at - submitted_at)) / 86400)::numeric, 1)
                           from public.complaints where provider_id = p_provider and status = 'closed'
                             and closed_at > now() - interval '365 days'),
    'avg_rating', (select round(avg(satisfaction_rating)::numeric, 1) from public.complaints
                    where provider_id = p_provider and satisfaction_rating is not null),
    'top_categories', (select coalesce(jsonb_agg(jsonb_build_object('name_ar', k.name_ar, 'name_en', k.name_en, 'count', t.n) order by t.n desc), '[]')
                        from (select category_id, count(*) as n from public.complaints
                               where provider_id = p_provider and submitted_at > now() - interval '180 days'
                               group by category_id order by count(*) desc limit 3) t
                        join public.complaint_categories k on k.id = t.category_id),
    'monthly_same_category', (select jsonb_agg(jsonb_build_object('month', to_char(m, 'YYYY-MM'), 'count',
                                 (select count(*) from public.complaints
                                   where provider_id = p_provider and category_id = p_category
                                     and submitted_at >= m and submitted_at < m + interval '1 month')) order by m)
                               from generate_series(date_trunc('month', now()) - interval '5 months', date_trunc('month', now()), interval '1 month') m)
  )
$$;

-- One complaint, without any personal data of the complainant
create or replace function public._ai_case(x public.complaints, with_outcome boolean)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'ref_no', x.ref_no, 'title', x.title, 'description', x.description,
    'provider', (select jsonb_build_object('ar', name_ar, 'en', name_en) from public.service_providers where id = x.provider_id),
    'category', (select jsonb_build_object('ar', name_ar, 'en', name_en) from public.complaint_categories where id = x.category_id),
    'status', x.status, 'priority', x.priority, 'submitted_at', x.submitted_at, 'closed_at', x.closed_at,
    'days_open', round(extract(epoch from (coalesce(x.closed_at, now()) - x.submitted_at)) / 86400)::int,
    'incident_date', x.incident_date, 'provider_response', x.provider_response,
    'expected_resolution', x.expected_resolution, 'resubmitted_count', x.resubmitted_count,
    'satisfaction_rating', x.satisfaction_rating,
    'info_requests', (select coalesce(jsonb_agg(jsonb_build_object('target', r.target, 'question', r.question,
                        'answered', r.status = 'answered', 'response', r.response) order by r.created_at), '[]')
                       from public.info_requests r where r.complaint_id = x.id),
    'recommendation', case when with_outcome then
                        (select jsonb_build_object('study_summary', r.study_summary, 'findings', r.findings,
                                 'recommendation', r.recommendation, 'proposed_outcome', r.proposed_outcome)
                           from public.recommendations r where r.complaint_id = x.id order by r.version desc limit 1) end,
    'decision', case when with_outcome then
                  (select jsonb_build_object('outcome', d.outcome, 'decision_text', d.decision_text, 'decided_at', d.decided_at)
                     from public.decisions d where d.complaint_id = x.id) end,
    'actions', case when with_outcome then
                 (select coalesce(jsonb_agg(jsonb_build_object('description', a.description, 'assignee_type', a.assignee_type,
                          'status', a.status) order by a.created_at), '[]')
                    from public.decision_actions a where a.complaint_id = x.id) end
  )
$$;

-- Everything the analysis needs, checked against the caller's permissions
create or replace function public.ai_case_context(p_cid uuid, p_other uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  c public.complaints;
  o public.complaints;
begin
  if not public.can_view_internal(p_cid) then raise exception 'FORBIDDEN'; end if;
  select * into c from public.complaints where id = p_cid;
  select * into o from public.complaints where id = p_other;
  if o.id is null or o.id = c.id then raise exception 'NOT_FOUND'; end if;
  if o.provider_id <> c.provider_id and o.category_id <> c.category_id then raise exception 'NOT_SIMILAR'; end if;

  return jsonb_build_object(
    'current', public._ai_case(c, false),
    'similar', public._ai_case(o, true),
    'similarity', public._similarity(c, o) || jsonb_build_object('shared_terms',
        public._shared_terms(c.title || ' ' || c.description, o.title || ' ' || o.description)),
    'provider_pattern', public._provider_pattern(c.provider_id, c.category_id),
    'similar_provider_pattern', case when o.provider_id <> c.provider_id
                                     then public._provider_pattern(o.provider_id, o.category_id) end
  );
end $$;

-- Cache of generated analyses (written by the Edge Function with the service key)
create table public.ai_insights (
  id            uuid primary key default gen_random_uuid(),
  complaint_id  uuid not null references public.complaints(id) on delete cascade,
  similar_id    uuid not null references public.complaints(id) on delete cascade,
  lang          text not null check (lang in ('ar', 'en')),
  engine        text not null check (engine in ('gemini', 'builtin')),
  model         text,
  context_hash  text not null,
  result        jsonb not null,
  created_by    uuid references public.profiles(id) on delete set null,
  created_at    timestamptz not null default now(),
  unique (complaint_id, similar_id, lang)
);
-- Server-side only: the Edge Function checks permissions through ai_case_context first
alter table public.ai_insights enable row level security;
revoke all on public.ai_insights from anon, authenticated;

-- ---------------------------------------------------------------------
-- 4) Public, aggregate statistics for the landing page (no personal data)
-- ---------------------------------------------------------------------
create or replace function public.public_stats()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'closed_total', (select count(*) from public.complaints where status = 'closed'),
    'avg_days', (select round(avg(extract(epoch from (closed_at - submitted_at)) / 86400)::numeric, 1)
                   from public.complaints where status = 'closed'),
    'satisfaction', (select round(avg(satisfaction_rating)::numeric, 1) from public.complaints where satisfaction_rating is not null),
    'providers', (select count(*) from public.service_providers where is_active)
  )
$$;

-- ---------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------
revoke execute on function
  public._norm_tokens(text), public._text_similarity(text, text), public._shared_terms(text, text, integer),
  public._similarity(public.complaints, public.complaints),
  public._provider_pattern(uuid, uuid), public._ai_case(public.complaints, boolean),
  public.similar_complaints(uuid), public.ai_case_context(uuid, uuid), public.public_stats()
from public, anon, authenticated;

grant execute on function public.similar_complaints(uuid), public.ai_case_context(uuid, uuid) to authenticated;
grant execute on function public.public_stats() to anon, authenticated;

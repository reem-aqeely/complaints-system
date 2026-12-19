-- =====================================================================
-- 02 Security — helper functions, Row Level Security, grants, storage
-- Principle: clients READ through RLS; every workflow WRITE goes through
-- the SECURITY DEFINER functions in 03_workflow.sql, which validate the
-- caller's role and the complaint's current status.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Helpers (SECURITY DEFINER so policies can read profiles without recursion)
-- ---------------------------------------------------------------------
create or replace function public.my_role()
returns public.user_role language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid() and is_active;
$$;

create or replace function public.my_profile()
returns public.profiles language sql stable security definer set search_path = public as $$
  select * from public.profiles where id = auth.uid() and is_active;
$$;

-- Can the current user see this complaint at all?
create or replace function public.can_view_complaint(cid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.complaints c
    join public.profiles p on p.id = auth.uid() and p.is_active
    where c.id = cid and (
         (p.role = 'beneficiary' and c.complainant_id = p.id)
      or  p.role in ('supervisor', 'admin')
      or (p.role = 'researcher' and (c.team_id = p.team_id or c.assigned_to = p.id))
      or (p.role = 'committee'  and exists (select 1 from public.recommendations r where r.complaint_id = c.id))
      or (p.role = 'provider'   and c.provider_id = p.provider_id and (
               exists (select 1 from public.info_requests r    where r.complaint_id = c.id and r.target = 'provider')
            or exists (select 1 from public.decision_actions a where a.complaint_id = c.id and a.provider_id = p.provider_id)))
      or (p.role = 'department' and (
               exists (select 1 from public.info_requests r    where r.complaint_id = c.id and r.target_department_id = p.department_id)
            or exists (select 1 from public.decision_actions a where a.complaint_id = c.id and a.department_id = p.department_id)))
    )
  );
$$;

-- Can the current user see internal working data (notes, recommendations, all requests)?
create or replace function public.can_view_internal(cid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.my_role() in ('supervisor', 'admin', 'researcher', 'committee')
     and public.can_view_complaint(cid);
$$;

create or replace function public.is_complainant(cid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.complaints where id = cid and complainant_id = auth.uid());
$$;

-- ---------------------------------------------------------------------
-- Enable RLS everywhere
-- ---------------------------------------------------------------------
alter table public.teams                enable row level security;
alter table public.departments          enable row level security;
alter table public.service_providers    enable row level security;
alter table public.complaint_categories enable row level security;
alter table public.profiles             enable row level security;
alter table public.complaints           enable row level security;
alter table public.complaint_events     enable row level security;
alter table public.info_requests        enable row level security;
alter table public.recommendations      enable row level security;
alter table public.decisions            enable row level security;
alter table public.decision_actions     enable row level security;
alter table public.attachments          enable row level security;
alter table public.notifications        enable row level security;
alter table public.sim_nafath_registry  enable row level security;  -- no policies: service role only
alter table public.auth_challenges      enable row level security;  -- no policies: service role only

-- ---------------------------------------------------------------------
-- Reference data: readable by everyone (needed by the complaint form),
-- managed by admins only.
-- ---------------------------------------------------------------------
create policy "lookup read" on public.teams                for select using (true);
create policy "lookup read" on public.departments          for select using (true);
create policy "lookup read" on public.service_providers    for select using (true);
create policy "lookup read" on public.complaint_categories for select using (true);

create policy "admin write" on public.teams                for all using (public.my_role() = 'admin') with check (public.my_role() = 'admin');
create policy "admin write" on public.departments          for all using (public.my_role() = 'admin') with check (public.my_role() = 'admin');
create policy "admin write" on public.service_providers    for all using (public.my_role() = 'admin') with check (public.my_role() = 'admin');
create policy "admin write" on public.complaint_categories for all using (public.my_role() = 'admin') with check (public.my_role() = 'admin');

-- ---------------------------------------------------------------------
-- Profiles
-- ---------------------------------------------------------------------
create policy "own profile" on public.profiles
  for select using (id = auth.uid());
create policy "internal staff read all profiles" on public.profiles
  for select using (public.my_role() in ('supervisor', 'admin', 'researcher', 'committee'));
create policy "everyone reads staff profiles" on public.profiles
  for select using (auth.uid() is not null and role <> 'beneficiary');
create policy "update own profile" on public.profiles
  for update using (id = auth.uid()) with check (id = auth.uid());

-- Users may change only these columns of their own profile (role etc. are admin-only)
revoke update on public.profiles from anon, authenticated;
grant  update (full_name, phone, beneficiary_type, id_type, id_number, nationality, preferred_lang)
  on public.profiles to authenticated;

-- ---------------------------------------------------------------------
-- Complaints and related records (read-only for clients)
-- ---------------------------------------------------------------------
create policy "view complaint" on public.complaints
  for select using (public.can_view_complaint(id));

create policy "view events" on public.complaint_events
  for select using (
    public.can_view_internal(complaint_id)
    or (visibility = 'public' and public.is_complainant(complaint_id))
  );

create policy "view requests" on public.info_requests
  for select using (
    public.can_view_internal(complaint_id)
    or (target = 'complainant' and public.is_complainant(complaint_id))
    or (target = 'provider'    and public.my_role() = 'provider'
        and target_provider_id = (public.my_profile()).provider_id)
    or (target = 'department'  and public.my_role() = 'department'
        and target_department_id = (public.my_profile()).department_id)
  );

create policy "view recommendations" on public.recommendations
  for select using (public.can_view_internal(complaint_id));

create policy "view decisions" on public.decisions
  for select using (public.can_view_complaint(complaint_id));

create policy "view actions" on public.decision_actions
  for select using (
    public.can_view_internal(complaint_id)
    or public.is_complainant(complaint_id)
    or (public.my_role() = 'provider'   and provider_id   = (public.my_profile()).provider_id)
    or (public.my_role() = 'department' and department_id = (public.my_profile()).department_id)
  );

-- Attachments: internal staff see all; complainant sees public ones;
-- providers/departments see public ones plus their own organisation's uploads.
create policy "view attachments" on public.attachments
  for select using (
    public.can_view_internal(complaint_id)
    or (visibility = 'public' and public.is_complainant(complaint_id))
    or (public.my_role() in ('provider', 'department') and public.can_view_complaint(complaint_id)
        and (visibility = 'public'
             or uploader_org_id = coalesce((public.my_profile()).provider_id, (public.my_profile()).department_id)))
  );
create policy "add attachment" on public.attachments
  for insert with check (uploaded_by = auth.uid() and public.can_view_complaint(complaint_id));

-- Stamp uploader role/organisation and force a safe visibility
create or replace function public.tg_attachment_defaults()
returns trigger language plpgsql security definer set search_path = public as $$
declare p public.profiles;
begin
  select * into p from public.profiles where id = new.uploaded_by;
  new.uploader_role   := p.role;
  new.uploader_org_id := coalesce(p.provider_id, p.department_id);
  if p.role = 'beneficiary' then
    new.visibility := 'public';
  elsif p.role in ('provider', 'department') then
    new.visibility := 'internal';
  end if;
  return new;
end $$;
create trigger attachments_defaults before insert on public.attachments
  for each row execute function public.tg_attachment_defaults();

-- Notifications: own only; users may only flip read_at
create policy "own notifications" on public.notifications
  for select using (user_id = auth.uid());
create policy "mark own notifications read" on public.notifications
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke update on public.notifications from anon, authenticated;
grant  update (read_at) on public.notifications to authenticated;

-- Defence in depth: no direct writes to workflow tables from clients
revoke insert, update, delete on public.complaints, public.complaint_events, public.info_requests,
  public.recommendations, public.decisions, public.decision_actions
  from anon, authenticated;
revoke all on public.sim_nafath_registry, public.auth_challenges from anon, authenticated;

-- ---------------------------------------------------------------------
-- Storage: private bucket "attachments", path = <complaint_id>/<uuid>-<file>
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('attachments', 'attachments', false, 10485760,
        array['application/pdf', 'image/png', 'image/jpeg', 'image/webp',
              'application/msword',
              'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
              'application/vnd.ms-excel',
              'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
              'text/plain'])
on conflict (id) do nothing;

create policy "upload complaint files" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'attachments'
    and public.can_view_complaint(((storage.foldername(name))[1])::uuid)
  );

-- Reading a file is allowed when the matching attachments row is visible (RLS above applies)
create policy "read complaint files" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'attachments'
    and exists (select 1 from public.attachments a where a.storage_path = name)
  );

-- ---------------------------------------------------------------------
-- Realtime for the notification bell
-- ---------------------------------------------------------------------
alter publication supabase_realtime add table public.notifications;

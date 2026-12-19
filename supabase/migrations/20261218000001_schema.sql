-- =====================================================================
-- Beneficiary Complaints Management System — 01 Schema
-- Tables, enums, sequences and housekeeping triggers.
-- Run order: 01_schema → 02_security → 03_workflow → seed.sql
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------
-- Enumerations
-- ---------------------------------------------------------------------
create type public.user_role as enum (
  'beneficiary',   -- citizen / resident / visitor who submits complaints
  'supervisor',    -- complaints supervisor: screening & distribution
  'researcher',    -- case researcher in a work team: studies the complaint
  'department',    -- respondent from an internal CST department
  'provider',      -- representative of a licensed service provider
  'committee',     -- member/secretary of the deciding committee
  'admin'          -- system administrator
);

create type public.beneficiary_type as enum ('citizen', 'resident', 'visitor');
create type public.id_type          as enum ('national_id', 'iqama', 'passport');

create type public.complaint_status as enum (
  'submitted',          -- received, waiting for screening
  'returned',           -- returned to complainant to complete data
  'in_study',           -- accepted and assigned to a researcher
  'pending_committee',  -- recommendation sent to committee
  'in_execution',       -- decision issued; follow-up of actions
  'closed',             -- final state (resolved)
  'rejected'            -- final state (not accepted at screening)
);

create type public.complaint_priority   as enum ('low', 'normal', 'high', 'urgent');
create type public.request_target        as enum ('provider', 'department', 'complainant');
create type public.request_status        as enum ('open', 'answered', 'cancelled');
create type public.decision_outcome      as enum ('upheld', 'partially_upheld', 'not_upheld');
create type public.action_status         as enum ('pending', 'completed', 'verified');
create type public.visibility_level      as enum ('public', 'internal');

-- ---------------------------------------------------------------------
-- Reference data
-- ---------------------------------------------------------------------
create table public.teams (
  id          uuid primary key default gen_random_uuid(),
  name_ar     text not null,
  name_en     text not null,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now()
);

create table public.departments (
  id          uuid primary key default gen_random_uuid(),
  name_ar     text not null,
  name_en     text not null,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now()
);

create table public.service_providers (
  id            uuid primary key default gen_random_uuid(),
  name_ar       text not null,
  name_en       text not null,
  sector        text not null default 'telecom' check (sector in ('telecom', 'technology', 'space')),
  contact_email text,
  is_active     boolean not null default true,
  created_at    timestamptz not null default now()
);

create table public.complaint_categories (
  id              uuid primary key default gen_random_uuid(),
  name_ar         text not null,
  name_en         text not null,
  sla_days        integer not null default 15 check (sla_days between 1 and 90),
  default_team_id uuid references public.teams(id) on delete set null,
  is_active       boolean not null default true,
  created_at      timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Users (1:1 with auth.users)
-- ---------------------------------------------------------------------
create table public.profiles (
  id                uuid primary key references auth.users(id) on delete cascade,
  full_name         text,
  email             text,
  phone             text,
  role              public.user_role not null default 'beneficiary',
  beneficiary_type  public.beneficiary_type,
  id_type           public.id_type,
  id_number         text,
  nationality       text,
  identity_verified boolean not null default false,   -- true when verified by (simulated) Nafath
  auth_method       text not null default 'email' check (auth_method in ('email', 'nafath', 'phone', 'seed')),
  team_id           uuid references public.teams(id) on delete set null,
  department_id     uuid references public.departments(id) on delete set null,
  provider_id       uuid references public.service_providers(id) on delete set null,
  preferred_lang    text not null default 'ar' check (preferred_lang in ('ar', 'en')),
  is_active         boolean not null default true,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create unique index profiles_identity_uq on public.profiles (id_type, id_number) where id_number is not null;
create unique index profiles_phone_uq    on public.profiles (phone) where phone is not null;
create index profiles_role_idx           on public.profiles (role);

-- ---------------------------------------------------------------------
-- Complaints and their lifecycle
-- ---------------------------------------------------------------------
create sequence public.complaint_ref_seq start 1001;

create table public.complaints (
  id                    uuid primary key default gen_random_uuid(),
  ref_no                text not null unique,
  complainant_id        uuid not null references public.profiles(id),
  provider_id           uuid not null references public.service_providers(id),
  category_id           uuid not null references public.complaint_categories(id),
  title                 text not null,
  description           text not null,
  service_number        text,              -- mobile / account number the complaint is about
  incident_date         date,
  contacted_provider    boolean not null default false,
  provider_ticket_no    text,              -- ticket number given by the provider
  provider_response     text,              -- what the provider answered (if anything)
  expected_resolution   text,              -- what the complainant expects
  status                public.complaint_status not null default 'submitted',
  priority              public.complaint_priority not null default 'normal',
  team_id               uuid references public.teams(id),
  assigned_to           uuid references public.profiles(id),
  sla_due_at            timestamptz,
  escalated_at          timestamptz,
  resubmitted_count     integer not null default 0,
  submitted_at          timestamptz not null default now(),
  closed_at             timestamptz,
  satisfaction_rating   smallint check (satisfaction_rating between 1 and 5),
  satisfaction_comment  text,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);
create index complaints_complainant_idx on public.complaints (complainant_id);
create index complaints_status_idx      on public.complaints (status);
create index complaints_team_idx        on public.complaints (team_id);
create index complaints_assigned_idx    on public.complaints (assigned_to);
create index complaints_provider_idx    on public.complaints (provider_id, category_id, submitted_at);

-- Audit trail: every action and correspondence on a complaint
create table public.complaint_events (
  id           bigint generated always as identity primary key,
  complaint_id uuid not null references public.complaints(id) on delete cascade,
  actor_id     uuid references public.profiles(id),
  actor_role   public.user_role,
  event_type   text not null,
  from_status  public.complaint_status,
  to_status    public.complaint_status,
  note         text,
  visibility   public.visibility_level not null default 'internal',
  meta         jsonb not null default '{}'::jsonb,
  created_at   timestamptz not null default now()
);
create index complaint_events_complaint_idx on public.complaint_events (complaint_id, created_at);

-- Requests for information/clarification (to provider, internal department or complainant)
create table public.info_requests (
  id                   uuid primary key default gen_random_uuid(),
  complaint_id         uuid not null references public.complaints(id) on delete cascade,
  target               public.request_target not null,
  target_provider_id   uuid references public.service_providers(id),
  target_department_id uuid references public.departments(id),
  question             text not null,
  response             text,
  status               public.request_status not null default 'open',
  requested_by         uuid not null references public.profiles(id),
  responded_by         uuid references public.profiles(id),
  due_at               timestamptz not null,
  reminded_at          timestamptz,
  created_at           timestamptz not null default now(),
  responded_at         timestamptz,
  constraint info_requests_target_chk check (
    (target = 'provider'    and target_provider_id   is not null) or
    (target = 'department'  and target_department_id is not null) or
    (target = 'complainant')
  )
);
create index info_requests_complaint_idx on public.info_requests (complaint_id);
create index info_requests_open_idx      on public.info_requests (status, due_at);

-- Study results and recommendation submitted to the committee (versioned)
create table public.recommendations (
  id                uuid primary key default gen_random_uuid(),
  complaint_id      uuid not null references public.complaints(id) on delete cascade,
  version           integer not null default 1,
  study_summary     text not null,
  findings          text not null,
  recommendation    text not null,
  proposed_outcome  public.decision_outcome not null,
  proposed_actions  jsonb not null default '[]'::jsonb,
  submitted_by      uuid not null references public.profiles(id),
  committee_note    text,             -- filled when the committee returns it
  created_at        timestamptz not null default now(),
  unique (complaint_id, version)
);

-- Final decision of the committee
create table public.decisions (
  id             uuid primary key default gen_random_uuid(),
  complaint_id   uuid not null unique references public.complaints(id) on delete cascade,
  outcome        public.decision_outcome not null,
  decision_text  text not null,
  decided_by     uuid not null references public.profiles(id),
  decided_at     timestamptz not null default now()
);

-- Actions resulting from the decision, followed up until closure
create table public.decision_actions (
  id               uuid primary key default gen_random_uuid(),
  complaint_id     uuid not null references public.complaints(id) on delete cascade,
  decision_id      uuid not null references public.decisions(id) on delete cascade,
  assignee_type    text not null check (assignee_type in ('provider', 'department')),
  provider_id      uuid references public.service_providers(id),
  department_id    uuid references public.departments(id),
  description      text not null,
  due_date         date not null,
  status           public.action_status not null default 'pending',
  completion_note  text,
  completed_by     uuid references public.profiles(id),
  completed_at     timestamptz,
  verified_by      uuid references public.profiles(id),
  verified_at      timestamptz,
  created_at       timestamptz not null default now(),
  constraint decision_actions_assignee_chk check (
    (assignee_type = 'provider'   and provider_id   is not null) or
    (assignee_type = 'department' and department_id is not null)
  )
);
create index decision_actions_complaint_idx on public.decision_actions (complaint_id);

-- Files attached to a complaint, a request response or an action
create table public.attachments (
  id              uuid primary key default gen_random_uuid(),
  complaint_id    uuid not null references public.complaints(id) on delete cascade,
  request_id      uuid references public.info_requests(id) on delete set null,
  action_id       uuid references public.decision_actions(id) on delete set null,
  uploaded_by     uuid not null default auth.uid() references public.profiles(id),
  uploader_role   public.user_role,
  uploader_org_id uuid,                 -- provider_id / department_id of uploader
  file_name       text not null,
  storage_path    text not null unique,
  mime_type       text,
  size_bytes      bigint,
  visibility      public.visibility_level not null default 'public',
  created_at      timestamptz not null default now()
);
create index attachments_complaint_idx on public.attachments (complaint_id);

-- In-app notifications (rendered in the user's language from type + meta)
create table public.notifications (
  id           bigint generated always as identity primary key,
  user_id      uuid not null references public.profiles(id) on delete cascade,
  complaint_id uuid references public.complaints(id) on delete cascade,
  type         text not null,
  meta         jsonb not null default '{}'::jsonb,
  read_at      timestamptz,
  created_at   timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, read_at, created_at desc);

-- ---------------------------------------------------------------------
-- Simulated external services (accessed only by the Edge Function
-- with the service role key; no RLS policies = no client access)
-- ---------------------------------------------------------------------
create table public.sim_nafath_registry (
  national_id   text primary key,
  id_type       public.id_type not null check (id_type in ('national_id', 'iqama')),
  full_name_ar  text not null,
  full_name_en  text not null,
  nationality   text not null,
  birth_date    date
);

create table public.auth_challenges (
  id             uuid primary key default gen_random_uuid(),
  method         text not null check (method in ('nafath', 'phone')),
  identifier     text not null,
  code_hash      text not null,
  attempts       integer not null default 0,
  consumed_at    timestamptz,
  expires_at     timestamptz not null,
  created_at     timestamptz not null default now()
);
create index auth_challenges_identifier_idx on public.auth_challenges (identifier, created_at desc);

-- ---------------------------------------------------------------------
-- Housekeeping triggers
-- ---------------------------------------------------------------------
create or replace function public.tg_set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger profiles_updated_at   before update on public.profiles   for each row execute function public.tg_set_updated_at();
create trigger complaints_updated_at before update on public.complaints for each row execute function public.tg_set_updated_at();

-- Create a profile for every new auth user.
-- Privileged fields (identity_verified, auth_method) are read only from
-- raw_app_meta_data, which only the service role can set.
create or replace function public.tg_handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  m  jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  am jsonb := coalesce(new.raw_app_meta_data, '{}'::jsonb);
begin
  insert into public.profiles (
    id, email, phone, full_name, beneficiary_type, id_type, id_number, nationality,
    identity_verified, auth_method, preferred_lang
  ) values (
    new.id,
    case when new.email like '%.sim.local' then null else new.email end,
    coalesce(nullif(new.phone, ''), nullif(m->>'phone', '')),
    nullif(trim(m->>'full_name'), ''),
    nullif(m->>'beneficiary_type', '')::public.beneficiary_type,
    nullif(m->>'id_type', '')::public.id_type,
    nullif(trim(m->>'id_number'), ''),
    nullif(trim(m->>'nationality'), ''),
    coalesce((am->>'identity_verified')::boolean, false),
    coalesce(am->>'auth_method', 'email'),
    coalesce(nullif(m->>'preferred_lang', ''), 'ar')
  );
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.tg_handle_new_user();

-- Identity fields verified by Nafath cannot be changed by the user afterwards.
create or replace function public.tg_protect_verified_identity()
returns trigger language plpgsql as $$
begin
  if old.identity_verified and (
       new.id_number   is distinct from old.id_number
    or new.id_type     is distinct from old.id_type
    or new.full_name   is distinct from old.full_name
  ) and current_setting('role', true) = 'authenticated' then
    raise exception 'IDENTITY_LOCKED';
  end if;
  return new;
end $$;

create trigger profiles_protect_identity
  before update on public.profiles
  for each row execute function public.tg_protect_verified_identity();

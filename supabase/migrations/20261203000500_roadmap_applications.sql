-- Skill progress, learning goals, certifications, weekly progress snapshots and the application tracker.
create table public.user_skill_progress (
  user_id uuid not null references auth.users (id) on delete cascade,
  skill_id uuid not null references public.skills (id) on delete cascade,
  status public.skill_status not null default 'not_started',
  proficiency smallint not null default 0 check (proficiency between 0 and 4),
  notes text check (char_length(notes) <= 4000),
  linked_projects jsonb not null default '[]'::jsonb,
  started_at timestamptz,
  completed_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, skill_id)
);
create trigger user_skill_progress_set_updated_at before update on public.user_skill_progress
  for each row execute function public.set_updated_at();

create table public.learning_goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  skill_id uuid references public.skills (id) on delete set null,
  title text not null check (char_length(title) between 1 and 200),
  target_date date,
  status public.goal_status not null default 'active',
  progress smallint not null default 0 check (progress between 0 and 100),
  notes text check (char_length(notes) <= 4000),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index learning_goals_user_idx on public.learning_goals (user_id, status, target_date);
create trigger learning_goals_set_updated_at before update on public.learning_goals
  for each row execute function public.set_updated_at();

create table public.user_certifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 200),
  issuer text check (char_length(issuer) <= 200),
  status public.certification_status not null default 'planned',
  target_date date,
  earned_at date,
  credential_url text check (credential_url is null or credential_url ~* '^https?://'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index user_certifications_user_idx on public.user_certifications (user_id);
create trigger user_certifications_set_updated_at before update on public.user_certifications
  for each row execute function public.set_updated_at();

-- One row per user per week so progress can be charted over time.
create table public.progress_snapshots (
  user_id uuid not null references auth.users (id) on delete cascade,
  week_start date not null,
  skills_completed integer not null default 0,
  skills_learning integer not null default 0,
  goals_completed integer not null default 0,
  certifications_earned integer not null default 0,
  average_match_score numeric(5, 2),
  qualified_listings integer not null default 0,
  applications_submitted integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, week_start)
);

create table public.applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  listing_id uuid references public.internship_listings (id) on delete set null,
  company_name text not null check (char_length(company_name) between 1 and 200),
  title text not null check (char_length(title) between 1 and 300),
  status public.application_status not null default 'saved',
  applied_at date,
  deadline date,
  application_url text check (application_url is null or application_url ~* '^https?://'),
  resume_version_id uuid references public.resume_versions (id) on delete set null,
  contact_name text check (char_length(contact_name) <= 200),
  contact_email text check (char_length(contact_email) <= 320),
  notes text check (char_length(notes) <= 8000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index applications_user_status_idx on public.applications (user_id, status);
create index applications_user_deadline_idx on public.applications (user_id, deadline) where deadline is not null;
create unique index applications_user_listing_unique on public.applications (user_id, listing_id) where listing_id is not null;
create index applications_listing_idx on public.applications (listing_id) where listing_id is not null;
create index applications_resume_version_idx on public.applications (resume_version_id) where resume_version_id is not null;
create trigger applications_set_updated_at before update on public.applications
  for each row execute function public.set_updated_at();

-- Application history plus dated items (interviews, follow-ups) that feed the calendar.
create table public.application_events (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind public.application_event_kind not null,
  title text not null check (char_length(title) between 1 and 200),
  scheduled_at timestamptz,
  from_status public.application_status,
  to_status public.application_status,
  notes text check (char_length(notes) <= 4000),
  created_at timestamptz not null default now()
);
create index application_events_application_idx on public.application_events (application_id, created_at desc);
create index application_events_user_schedule_idx on public.application_events (user_id, scheduled_at) where scheduled_at is not null;

-- Record every status change automatically so history cannot be skipped by a client.
create or replace function public.log_application_status_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.application_events (application_id, user_id, kind, title, to_status)
    values (new.id, new.user_id, 'status_change', 'Added to tracker', new.status);
  elsif new.status is distinct from old.status then
    insert into public.application_events (application_id, user_id, kind, title, from_status, to_status)
    values (new.id, new.user_id, 'status_change', 'Status changed', old.status, new.status);
  end if;
  return new;
end;
$$;
create trigger applications_log_status after insert or update of status on public.applications
  for each row execute function public.log_application_status_change();

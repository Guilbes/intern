-- Notifications, weekly reports, assistant history, background job queue and rate limiting.
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  type public.notification_type not null,
  title text not null,
  body text,
  link text,
  dedupe_key text not null,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, dedupe_key)
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_user_unread_idx on public.notifications (user_id) where read_at is null;

create table public.weekly_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  week_start date not null,
  run_id uuid references public.research_runs (id) on delete set null,
  report jsonb not null,
  generated_at timestamptz not null default now(),
  unique (user_id, week_start)
);

create table public.assistant_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null check (char_length(content) between 1 and 20000),
  created_at timestamptz not null default now()
);
create index assistant_messages_user_idx on public.assistant_messages (user_id, created_at desc);

-- Durable work queue. Jobs in a run are staged: a job is only claimable once every
-- lower stage of the same run has finished, which gives fan-out / fan-in without a broker.
create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  run_id uuid references public.research_runs (id) on delete cascade,
  user_id uuid references auth.users (id) on delete cascade,
  type text not null,
  stage smallint not null default 0,
  payload jsonb not null default '{}'::jsonb,
  status public.job_status not null default 'queued',
  attempts smallint not null default 0,
  max_attempts smallint not null default 3,
  run_at timestamptz not null default now(),
  locked_at timestamptz,
  last_error text,
  result jsonb,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
create index jobs_claim_idx on public.jobs (run_at, stage, created_at) where status = 'queued';
create index jobs_run_idx on public.jobs (run_id, stage, status);
create index jobs_running_idx on public.jobs (locked_at) where status = 'running';
create index jobs_user_idx on public.jobs (user_id) where user_id is not null;

create table public.rate_limits (
  key text not null,
  window_start timestamptz not null,
  count integer not null default 1,
  primary key (key, window_start)
);

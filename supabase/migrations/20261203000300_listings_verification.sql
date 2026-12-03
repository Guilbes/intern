-- Internship listings (shared catalog), where they were seen, verification history and hiring evidence.
create table public.internship_listings (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  company_name text not null,
  title text not null check (char_length(title) between 1 and 300),
  normalized_title text not null,
  category public.internship_category not null,
  description text not null default '',
  location text,
  arrangement public.work_arrangement not null default 'unknown',
  source_type public.source_type not null,
  source_name text not null,
  source_url text not null,
  official_url text,                 -- posting on the company's own site / ATS, when known
  apply_url text not null,
  external_id text,
  -- Canonical identity used to prevent duplicates across runs and sources.
  dedupe_key text not null unique,
  posted_at timestamptz,
  posted_at_source text not null default 'unknown' check (posted_at_source in ('ats_api', 'page', 'search', 'archive', 'unknown')),
  deadline date,
  compensation text,
  requirements jsonb not null default '{}'::jsonb,
  requirements_method text not null default 'heuristic' check (requirements_method in ('llm', 'heuristic')),
  content_hash text,
  status public.listing_status not null default 'active',
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  closed_at timestamptz,
  repost_count smallint not null default 0 check (repost_count >= 0),
  verification_tier public.verification_tier not null default 'unconfirmed',
  verification_score smallint not null default 0 check (verification_score between 0 and 100),
  last_verified_at timestamptz,
  search tsvector generated always as (
    setweight(to_tsvector('english', coalesce(title, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(company_name, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(location, '')), 'B')
  ) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index internship_listings_status_category_idx on public.internship_listings (status, category);
create index internship_listings_company_idx on public.internship_listings (company_id);
create index internship_listings_active_score_idx on public.internship_listings (verification_score desc, posted_at desc nulls last)
  where status = 'active';
create index internship_listings_first_seen_idx on public.internship_listings (first_seen_at desc);
create index internship_listings_verify_queue_idx on public.internship_listings (last_verified_at nulls first)
  where status = 'active';
create index internship_listings_deadline_idx on public.internship_listings (deadline) where deadline is not null;
create index internship_listings_search_idx on public.internship_listings using gin (search);
-- Used to detect the same role being posted again under a new id.
create index internship_listings_repost_idx on public.internship_listings (company_id, normalized_title);
create trigger internship_listings_set_updated_at before update on public.internship_listings
  for each row execute function public.set_updated_at();

-- Every place a listing has been observed (official feed, job boards, search results).
create table public.listing_sources (
  listing_id uuid not null references public.internship_listings (id) on delete cascade,
  source_url text not null,
  source_name text not null,
  source_type public.source_type not null,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  primary key (listing_id, source_url)
);

create table public.research_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete cascade,   -- null for the scheduled, system-wide run
  trigger public.run_trigger not null,
  status public.run_status not null default 'queued',
  categories public.internship_category[] not null default '{}',
  stats jsonb not null default '{}'::jsonb,
  error text,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz
);
create index research_runs_user_idx on public.research_runs (user_id, created_at desc);
create index research_runs_open_idx on public.research_runs (status) where status in ('queued', 'running');

create table public.research_run_events (
  id bigint generated always as identity primary key,
  run_id uuid not null references public.research_runs (id) on delete cascade,
  level text not null default 'info' check (level in ('info', 'warn', 'error')),
  message text not null,
  data jsonb,
  created_at timestamptz not null default now()
);
create index research_run_events_run_idx on public.research_run_events (run_id, id);

-- Append-only: one row per verification pass, never overwritten.
create table public.verification_checks (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.internship_listings (id) on delete cascade,
  run_id uuid references public.research_runs (id) on delete set null,
  checked_at timestamptz not null default now(),
  link_status public.link_status not null,
  http_status smallint,
  final_url text,
  on_official_site boolean,          -- null = could not be determined
  in_live_feed boolean,              -- null = no official feed available to check
  application_status public.open_status not null,
  posted_at timestamptz,
  posting_age_days integer,
  repost_count smallint not null default 0,
  suspicious_flags jsonb not null default '[]'::jsonb,
  evidence_counts jsonb not null default '{}'::jsonb,
  score smallint not null check (score between 0 and 100),
  score_breakdown jsonb not null,
  tier public.verification_tier not null
);
create index verification_checks_listing_idx on public.verification_checks (listing_id, checked_at desc);

create table public.hiring_evidence (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  listing_id uuid references public.internship_listings (id) on delete set null,
  evidence_type public.evidence_type not null,
  source_name text not null,
  source_url text not null check (source_url ~* '^https?://'),
  title text,
  snippet text,
  published_at date,                 -- null when the source does not state a date
  collected_at timestamptz not null default now(),
  demonstrates text not null,
  confidence public.confidence_level not null,
  classification_method text not null check (classification_method in ('llm', 'heuristic', 'system')),
  is_official_source boolean not null default false,
  link_ok boolean,                   -- null = link not yet checked
  link_checked_at timestamptz,
  created_at timestamptz not null default now(),
  unique (company_id, source_url)
);
create index hiring_evidence_company_idx on public.hiring_evidence (company_id, collected_at desc);
create index hiring_evidence_listing_idx on public.hiring_evidence (listing_id) where listing_id is not null;

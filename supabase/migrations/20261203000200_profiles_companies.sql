-- User profile (1:1 with auth.users) and the shared company catalog.
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text check (char_length(full_name) <= 120),
  school text check (char_length(school) <= 160),
  major text check (char_length(major) <= 160),
  degree_level text check (degree_level in ('high_school', 'associate', 'bachelor', 'master', 'doctorate', 'bootcamp', 'other')),
  graduation_date date,
  location text check (char_length(location) <= 160),
  work_authorization text check (work_authorization in ('us_citizen', 'permanent_resident', 'visa_requires_sponsorship', 'visa_no_sponsorship', 'other')),
  career_goal text check (char_length(career_goal) <= 1000),
  preferred_categories public.internship_category[] not null default '{help_desk,it_support,technical_support,cybersecurity,information_technology,grc}',
  preferred_locations text[] not null default '{}',
  preferred_arrangements public.work_arrangement[] not null default '{remote,hybrid,onsite}',
  strong_match_threshold smallint not null default 70 check (strong_match_threshold between 40 and 95),
  weekly_research_enabled boolean not null default true,
  email_notifications boolean not null default false,
  muted_notification_types public.notification_type[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger profiles_set_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

-- Create the profile row as soon as the auth user exists.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, nullif(left(coalesce(new.raw_user_meta_data ->> 'full_name', ''), 120), ''))
  on conflict (id) do nothing;
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create table public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 200),
  normalized_name text not null unique,
  website_url text,
  website_domain text,
  careers_url text,
  ats_provider public.ats_provider,
  ats_board_token text,
  is_active boolean not null default true,
  -- Result of the last attempt to read the company's official job feed.
  source_status text not null default 'unchecked' check (source_status in ('unchecked', 'ok', 'not_found', 'error')),
  source_error text,
  last_researched_at timestamptz,
  last_evidence_check_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint companies_ats_pair check ((ats_provider is null) = (ats_board_token is null))
);
create unique index companies_ats_unique on public.companies (ats_provider, ats_board_token)
  where ats_board_token is not null;
create index companies_active_research_idx on public.companies (last_researched_at nulls first) where is_active;
create index companies_domain_idx on public.companies (website_domain);
create trigger companies_set_updated_at before update on public.companies
  for each row execute function public.set_updated_at();

create table public.user_company_watchlist (
  user_id uuid not null references auth.users (id) on delete cascade,
  company_id uuid not null references public.companies (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, company_id)
);
create index user_company_watchlist_company_idx on public.user_company_watchlist (company_id);

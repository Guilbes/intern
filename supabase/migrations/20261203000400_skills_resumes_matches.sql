-- Skill catalog, resumes and resume-to-listing match results.
create table public.skills (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null,
  category public.skill_category not null,
  aliases text[] not null default '{}',
  difficulty public.skill_difficulty not null default 'beginner',
  resources jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);
create index skills_category_idx on public.skills (category);

create table public.listing_skills (
  listing_id uuid not null references public.internship_listings (id) on delete cascade,
  skill_id uuid not null references public.skills (id) on delete cascade,
  level public.requirement_level not null,
  primary key (listing_id, skill_id)
);
create index listing_skills_skill_idx on public.listing_skills (skill_id);

create table public.resumes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null default 'My resume' check (char_length(title) between 1 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index resumes_user_idx on public.resumes (user_id);
create trigger resumes_set_updated_at before update on public.resumes
  for each row execute function public.set_updated_at();

create table public.resume_versions (
  id uuid primary key default gen_random_uuid(),
  resume_id uuid not null references public.resumes (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  label text not null check (char_length(label) between 1 and 120),
  storage_path text not null unique,   -- object in the private "resumes" bucket; the file itself is never modified
  original_filename text not null,
  mime_type text not null check (mime_type in (
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  )),
  file_size integer not null check (file_size > 0 and file_size <= 5242880),
  sha256 text not null,
  is_primary boolean not null default false,
  parse_status public.parse_status not null default 'pending',
  parse_error text,
  raw_text text,
  extraction_method text check (extraction_method in ('llm', 'heuristic')),
  ai_extraction jsonb,                 -- what the extractor produced, kept unchanged
  profile jsonb,                       -- the working copy the user may correct
  analysis jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index resume_versions_user_idx on public.resume_versions (user_id, created_at desc);
create index resume_versions_resume_idx on public.resume_versions (resume_id);
-- At most one primary version per user.
create unique index resume_versions_one_primary_idx on public.resume_versions (user_id) where is_primary;
create trigger resume_versions_set_updated_at before update on public.resume_versions
  for each row execute function public.set_updated_at();

create table public.resume_skills (
  id uuid primary key default gen_random_uuid(),
  resume_version_id uuid not null references public.resume_versions (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  skill_id uuid references public.skills (id) on delete set null,
  name text not null check (char_length(name) between 1 and 120),
  normalized_name text not null,
  kind text not null check (kind in ('technical', 'programming_language', 'operating_system', 'tool', 'certification')),
  source text not null default 'extracted' check (source in ('extracted', 'manual')),
  created_at timestamptz not null default now(),
  unique (resume_version_id, kind, normalized_name)
);
create index resume_skills_user_idx on public.resume_skills (user_id);
create index resume_skills_skill_idx on public.resume_skills (skill_id) where skill_id is not null;

-- Latest match of a user's primary resume against a listing.
create table public.resume_matches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  listing_id uuid not null references public.internship_listings (id) on delete cascade,
  resume_version_id uuid not null references public.resume_versions (id) on delete cascade,
  score smallint not null check (score between 0 and 100),
  required_coverage numeric(4, 3) check (required_coverage between 0 and 1),
  result jsonb not null,               -- full breakdown: components, met / unmet, recommendations, explanation
  computed_at timestamptz not null default now(),
  unique (user_id, listing_id)
);
create index resume_matches_user_score_idx on public.resume_matches (user_id, score desc);
create index resume_matches_listing_idx on public.resume_matches (listing_id);
create index resume_matches_version_idx on public.resume_matches (resume_version_id);

create table public.dismissed_listings (
  user_id uuid not null references auth.users (id) on delete cascade,
  listing_id uuid not null references public.internship_listings (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, listing_id)
);

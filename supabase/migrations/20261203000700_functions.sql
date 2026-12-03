-- Server-side functions: job queue, rate limiting, skill demand and primary-resume switching.

-- Claim the next runnable job. Expired locks are recovered first so a crashed worker
-- can never strand work. SKIP LOCKED lets several workers drain the queue safely.
create or replace function public.claim_next_job(p_lock_timeout_seconds integer default 600)
returns setof public.jobs
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.jobs
  set status = (case when attempts >= max_attempts then 'failed' else 'queued' end)::public.job_status,
      finished_at = case when attempts >= max_attempts then now() else null end,
      locked_at = null,
      last_error = 'Lock expired before the job finished'
  where status = 'running'
    and locked_at < now() - make_interval(secs => p_lock_timeout_seconds);

  return query
  with next_job as (
    select j.id
    from public.jobs j
    where j.status = 'queued'
      and j.run_at <= now()
      and not exists (
        select 1 from public.jobs earlier
        where earlier.run_id = j.run_id
          and earlier.stage < j.stage
          and earlier.status in ('queued', 'running')
      )
    order by j.run_at, j.stage, j.created_at
    limit 1
    for update of j skip locked
  )
  update public.jobs j
  set status = 'running', locked_at = now(), attempts = j.attempts + 1
  from next_job
  where j.id = next_job.id
  returning j.*;
end;
$$;

-- Fixed-window rate limiter. Returns true while the caller is within the limit.
create or replace function public.check_rate_limit(p_key text, p_limit integer, p_window_seconds integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_window timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  v_count integer;
begin
  if p_limit < 1 or p_window_seconds < 1 then
    raise exception 'Invalid rate limit configuration';
  end if;
  insert into public.rate_limits as rl (key, window_start, count)
  values (p_key, v_window, 1)
  on conflict (key, window_start) do update set count = rl.count + 1
  returning rl.count into v_count;
  return v_count <= p_limit;
end;
$$;

create or replace function public.purge_expired_rate_limits()
returns integer
language sql
security definer
set search_path = ''
as $$
  with removed as (
    delete from public.rate_limits where window_start < now() - interval '2 days' returning 1
  )
  select count(*)::integer from removed;
$$;

-- How often each skill is requested by currently active listings, optionally limited to categories.
create or replace function public.get_skill_demand(p_categories public.internship_category[] default null)
returns table (skill_id uuid, required_count bigint, preferred_count bigint, listing_count bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select ls.skill_id,
         count(*) filter (where ls.level = 'required'),
         count(*) filter (where ls.level = 'preferred'),
         count(*)
  from public.listing_skills ls
  join public.internship_listings l on l.id = ls.listing_id
  where l.status = 'active'
    and (p_categories is null or l.category = any (p_categories))
  group by ls.skill_id;
$$;

-- Switch the caller's primary resume version atomically.
create or replace function public.set_primary_resume_version(p_version_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
begin
  if v_user is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;
  if not exists (select 1 from public.resume_versions where id = p_version_id and user_id = v_user) then
    raise exception 'Resume version not found' using errcode = 'P0002';
  end if;
  update public.resume_versions set is_primary = false
  where user_id = v_user and is_primary and id <> p_version_id;
  update public.resume_versions set is_primary = true
  where id = p_version_id and user_id = v_user;
end;
$$;

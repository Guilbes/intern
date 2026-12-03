-- Row-level security. Two rules cover the whole schema:
--   1. Shared catalog tables are readable by signed-in users and writable only by the server (service role).
--   2. Personal tables are visible to and writable by their owner only.
-- The service role bypasses RLS; tables with no policy are therefore server-only.

do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- Privileges: nothing for anonymous visitors, least privilege for signed-in users.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
grant usage on schema public to authenticated, service_role;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
grant execute on function public.get_skill_demand(public.internship_category[]) to authenticated;
grant execute on function public.set_primary_resume_version(uuid) to authenticated;

-- ---------- Shared catalog: read-only ----------
grant select on public.companies, public.internship_listings, public.listing_sources,
  public.verification_checks, public.hiring_evidence, public.skills, public.listing_skills to authenticated;

create policy "Signed-in users can read companies" on public.companies
  for select to authenticated using (true);
create policy "Signed-in users can read listings" on public.internship_listings
  for select to authenticated using (true);
create policy "Signed-in users can read listing sources" on public.listing_sources
  for select to authenticated using (true);
create policy "Signed-in users can read verification history" on public.verification_checks
  for select to authenticated using (true);
create policy "Signed-in users can read hiring evidence" on public.hiring_evidence
  for select to authenticated using (true);
create policy "Signed-in users can read skills" on public.skills
  for select to authenticated using (true);
create policy "Signed-in users can read listing skills" on public.listing_skills
  for select to authenticated using (true);

-- ---------- Profiles ----------
grant select, update on public.profiles to authenticated;
create policy "Users read their own profile" on public.profiles
  for select to authenticated using (id = (select auth.uid()));
create policy "Users update their own profile" on public.profiles
  for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- ---------- Owner-only tables with full CRUD ----------
grant select, insert, update, delete on
  public.user_company_watchlist, public.resumes, public.resume_versions, public.resume_skills,
  public.resume_matches, public.dismissed_listings, public.user_skill_progress, public.learning_goals,
  public.user_certifications, public.progress_snapshots, public.applications, public.application_events
to authenticated;
grant select, insert, delete on public.assistant_messages to authenticated;

do $$
declare t text;
begin
  foreach t in array array[
    'user_company_watchlist', 'resumes', 'dismissed_listings', 'user_skill_progress', 'learning_goals',
    'user_certifications', 'progress_snapshots', 'applications', 'assistant_messages'
  ] loop
    execute format(
      'create policy "Owners manage their rows" on public.%I for all to authenticated
         using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
  end loop;
end $$;

-- Child rows must also point at a parent the caller owns.
create policy "Owners manage their resume versions" on public.resume_versions
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.resumes r where r.id = resume_id and r.user_id = (select auth.uid()))
  );
create policy "Owners manage their resume skills" on public.resume_skills
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.resume_versions v where v.id = resume_version_id and v.user_id = (select auth.uid()))
  );
create policy "Owners manage their match results" on public.resume_matches
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.resume_versions v where v.id = resume_version_id and v.user_id = (select auth.uid()))
  );
create policy "Owners manage their application events" on public.application_events
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.applications a where a.id = application_id and a.user_id = (select auth.uid()))
  );

-- ---------- Server-written, owner-readable ----------
grant select, delete on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;   -- users may only mark as read
create policy "Users read their notifications" on public.notifications
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Users mark their notifications read" on public.notifications
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Users delete their notifications" on public.notifications
  for delete to authenticated using (user_id = (select auth.uid()));

grant select on public.weekly_reports, public.research_runs, public.research_run_events to authenticated;
create policy "Users read their weekly reports" on public.weekly_reports
  for select to authenticated using (user_id = (select auth.uid()));
-- Scheduled system-wide runs (user_id is null) are visible to everyone; manual runs only to their owner.
create policy "Users read their own and scheduled runs" on public.research_runs
  for select to authenticated using (user_id is null or user_id = (select auth.uid()));
create policy "Users read events of visible runs" on public.research_run_events
  for select to authenticated using (
    exists (
      select 1 from public.research_runs r
      where r.id = run_id and (r.user_id is null or r.user_id = (select auth.uid()))
    )
  );

-- public.jobs and public.rate_limits intentionally have no policies and no grants: server only.

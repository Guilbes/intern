-- Extensions, enumerated types and shared trigger helpers.
create extension if not exists pg_trgm with schema extensions;

create type public.internship_category as enum (
  'help_desk', 'it_support', 'technical_support', 'cybersecurity',
  'information_technology', 'computer_science', 'it_risk_management', 'grc',
  'security_analyst', 'systems_administration', 'network_administration'
);
create type public.listing_status as enum ('active', 'closed', 'expired', 'unreachable');
create type public.source_type as enum (
  'company_ats', 'company_site', 'government_board', 'university_board', 'job_board', 'search_result'
);
create type public.ats_provider as enum ('greenhouse', 'lever', 'ashby');
create type public.work_arrangement as enum ('remote', 'hybrid', 'onsite', 'unknown');

-- The five verification tiers. Order matters: strongest claim first.
create type public.verification_tier as enum (
  'verified_recent_hire',      -- active official posting AND verified evidence the company recently hired interns/entry-level staff
  'verified_active_posting',   -- confirmed live on the company's own careers system
  'recruiting_activity',       -- evidence of recruiting activity, posting not confirmed on the official site
  'unconfirmed',               -- nothing could be confirmed either way
  'stale_or_suspicious'        -- closed, dead link, very old, repeatedly reposted or flagged
);
create type public.link_status as enum ('working', 'broken', 'redirected_generic', 'blocked', 'unchecked');
create type public.open_status as enum ('open', 'closed', 'unknown');
create type public.evidence_type as enum (
  'intern_welcome_announcement', 'university_recruiting', 'employee_profile_update',
  'internship_program_page', 'hiring_update', 'archived_posting_history', 'active_official_postings'
);
create type public.confidence_level as enum ('high', 'medium', 'low');
create type public.skill_category as enum (
  'help_desk_it_support', 'networking', 'cybersecurity', 'operating_systems',
  'programming', 'cloud_computing', 'risk_grc', 'professional'
);
create type public.skill_difficulty as enum ('beginner', 'intermediate', 'advanced');
create type public.skill_status as enum ('not_started', 'learning', 'completed');
create type public.requirement_level as enum ('required', 'preferred');
create type public.goal_status as enum ('active', 'completed', 'abandoned');
create type public.certification_status as enum ('planned', 'in_progress', 'earned');
create type public.application_status as enum (
  'interested', 'saved', 'planning_to_apply', 'applied', 'assessment', 'interview', 'rejected', 'accepted'
);
create type public.application_event_kind as enum ('status_change', 'interview', 'follow_up', 'note');
create type public.notification_type as enum (
  'new_internships', 'strong_match', 'deadline', 'verification_change',
  'listing_expired', 'goal_completed', 'weekly_report', 'research_finished'
);
create type public.run_trigger as enum ('manual', 'scheduled');
create type public.run_status as enum ('queued', 'running', 'succeeded', 'partial', 'failed');
create type public.job_status as enum ('queued', 'running', 'succeeded', 'failed');
create type public.parse_status as enum ('pending', 'parsed', 'failed');

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

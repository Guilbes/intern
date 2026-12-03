import "server-only";
import { SUBMITTED_STATUSES, VERIFICATION_TIERS, type VerificationTier } from "@/lib/domain/enums";
import { parseWeeklyReport } from "@/lib/domain/schemas";
import { addDays, formatDate, toIsoDate } from "@/lib/dates";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import { recommendSkills } from "@/server/roadmap/priorities";
import { getRoadmap } from "@/server/roadmap/service";

export type NextStep = { title: string; detail: string; href: string; action: string };

export async function getDashboard(client: AppSupabaseClient, userId: string, now: Date = new Date()) {
  const weekAgo = addDays(now, -7).toISOString();
  const today = toIsoDate(now);
  const { data: profile, error: profileError } = await client
    .from("profiles")
    .select("*")
    .eq("id", userId)
    .maybeSingle();
  if (profileError) throw new Error(`Could not load profile: ${profileError.message}`);
  const threshold = profile?.strong_match_threshold ?? 70;

  const count = (query: PromiseLike<{ count: number | null; error: { message: string } | null }>) =>
    Promise.resolve(query).then((result) => {
      if (result.error) throw new Error(`Could not load dashboard counts: ${result.error.message}`);
      return result.count ?? 0;
    });
  const head = { count: "exact", head: true } as const;

  const [discovered, active, tierCounts, matching, submitted, primaryResume] = await Promise.all([
    count(client.from("internship_listings").select("id", head)),
    count(client.from("internship_listings").select("id", head).eq("status", "active")),
    Promise.all(
      VERIFICATION_TIERS.map(
        async (tier) =>
          [
            tier,
            await count(
              client
                .from("internship_listings")
                .select("id", head)
                .eq("status", "active")
                .eq("verification_tier", tier),
            ),
          ] as const,
      ),
    ),
    count(
      client
        .from("resume_matches")
        .select("id, internship_listings!inner(status)", head)
        .eq("user_id", userId)
        .gte("score", threshold)
        .eq("internship_listings.status", "active"),
    ),
    count(
      client
        .from("applications")
        .select("id", head)
        .eq("user_id", userId)
        .in("status", [...SUBMITTED_STATUSES]),
    ),
    client
      .from("resume_versions")
      .select("id, label, parse_status")
      .eq("user_id", userId)
      .eq("is_primary", true)
      .maybeSingle(),
  ]);

  const [opportunities, deadlines, events, goals, learning, report, lastRun, topMatches, roadmap] =
    await Promise.all([
      client
        .from("internship_listings")
        .select(
          "id, title, company_name, category, location, arrangement, verification_tier, verification_score, first_seen_at, resume_matches(score)",
        )
        .eq("status", "active")
        .neq("verification_tier", "stale_or_suspicious")
        .gte("first_seen_at", weekAgo)
        .order("verification_score", { ascending: false })
        .limit(8),
      client
        .from("applications")
        .select("id, title, company_name, deadline, status")
        .eq("user_id", userId)
        .gte("deadline", today)
        .not("status", "in", "(rejected,accepted)")
        .order("deadline")
        .limit(6),
      client
        .from("application_events")
        .select("id, title, kind, scheduled_at, application_id, applications(company_name, title)")
        .eq("user_id", userId)
        .gte("scheduled_at", now.toISOString())
        .order("scheduled_at")
        .limit(6),
      client
        .from("learning_goals")
        .select("id, title, target_date, progress, status")
        .eq("user_id", userId)
        .eq("status", "active")
        .order("target_date", { ascending: true, nullsFirst: false })
        .limit(5),
      client
        .from("user_skill_progress")
        .select("proficiency, skills(name, slug)")
        .eq("user_id", userId)
        .eq("status", "learning")
        .limit(8),
      client
        .from("weekly_reports")
        .select("id, week_start, generated_at, report")
        .eq("user_id", userId)
        .order("week_start", { ascending: false })
        .limit(1)
        .maybeSingle(),
      client
        .from("research_runs")
        .select("id, status, trigger, created_at, finished_at")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      client
        .from("resume_matches")
        .select(
          "score, internship_listings!inner(id, title, company_name, status, verification_tier, applications(status))",
        )
        .eq("user_id", userId)
        .eq("internship_listings.status", "active")
        .in("internship_listings.verification_tier", ["verified_recent_hire", "verified_active_posting"])
        .gte("score", threshold)
        .order("score", { ascending: false })
        .limit(10),
      getRoadmap(client, userId),
    ]);
  for (const result of [
    opportunities,
    deadlines,
    events,
    goals,
    learning,
    report,
    lastRun,
    topMatches,
    primaryResume,
  ]) {
    if (result.error) throw new Error(`Could not load dashboard: ${result.error.message}`);
  }

  const tiers = Object.fromEntries(tierCounts) as Record<VerificationTier, number>;
  const verified = tiers.verified_recent_hire + tiers.verified_active_posting;
  const hasResume = Boolean(primaryResume.data);
  const unapplied = (topMatches.data ?? []).filter(
    (match) =>
      match.internship_listings.applications.length === 0 ||
      match.internship_listings.applications.every((a) => !SUBMITTED_STATUSES.includes(a.status)),
  );
  const recommendedSkill = recommendSkills(roadmap.skills, 1)[0];
  const nextDeadline = deadlines.data?.[0];
  const parsedReport = report.data ? parseWeeklyReport(report.data.report) : null;

  // Each step is derived from the user's actual state; none is shown unless it applies.
  const nextSteps: NextStep[] = [];
  if (!hasResume) {
    nextSteps.push({
      title: "Upload your resume",
      detail: "Match scores, skill gaps and recommendations all depend on it.",
      href: "/resumes",
      action: "Open Resume Center",
    });
  }
  if (profile && (!profile.degree_level || !profile.graduation_date || !profile.work_authorization)) {
    nextSteps.push({
      title: "Complete your profile",
      detail: "Degree, graduation date and work authorization are used to check eligibility rules.",
      href: "/settings",
      action: "Open Settings",
    });
  }
  if (active === 0) {
    nextSteps.push({
      title: "Run your first research",
      detail: "No internships have been collected yet.",
      href: "/research",
      action: "Open Research Agent",
    });
  }
  if (nextDeadline?.deadline) {
    nextSteps.push({
      title: `Deadline ${formatDate(nextDeadline.deadline)}: ${nextDeadline.title}`,
      detail: `${nextDeadline.company_name} closes soon and you have not applied yet.`,
      href: `/applications/${nextDeadline.id}`,
      action: "Open application",
    });
  }
  const topUnapplied = unapplied[0];
  if (topUnapplied) {
    nextSteps.push({
      title: `Apply to ${topUnapplied.internship_listings.title}`,
      detail: `${topUnapplied.internship_listings.company_name}: match ${topUnapplied.score}/100 on a verified posting${unapplied.length > 1 ? `, plus ${unapplied.length - 1} more like it` : ""}.`,
      href: `/internships/${topUnapplied.internship_listings.id}`,
      action: "Review listing",
    });
  }
  if (recommendedSkill && hasResume) {
    nextSteps.push({
      title: `Start learning ${recommendedSkill.name}`,
      detail: `Requested by ${recommendedSkill.listingCount} active internship${recommendedSkill.listingCount === 1 ? "" : "s"} in your categories and not on your resume yet.`,
      href: "/roadmap",
      action: "Open roadmap",
    });
  }

  return {
    profile,
    stats: { discovered, active, verified, matching, submitted },
    tiers,
    hasResume,
    opportunities: (opportunities.data ?? []).map(({ resume_matches, ...listing }) => ({
      ...listing,
      matchScore: resume_matches[0]?.score ?? null,
    })),
    deadlines: deadlines.data ?? [],
    events: events.data ?? [],
    goals: goals.data ?? [],
    learning: (learning.data ?? []).flatMap((row) =>
      row.skills ? [{ name: row.skills.name, slug: row.skills.slug, proficiency: row.proficiency }] : [],
    ),
    report:
      report.data && parsedReport
        ? {
            id: report.data.id,
            weekStart: report.data.week_start,
            generatedAt: report.data.generated_at,
            totals: parsedReport.totals,
          }
        : null,
    lastRun: lastRun.data,
    nextSteps: nextSteps.slice(0, 5),
  };
}

export type DashboardData = Awaited<ReturnType<typeof getDashboard>>;

import "server-only";
import { APPLICATION_STATUS_LABELS, PROFICIENCY_LABELS, TIER_META } from "@/lib/domain/enums";
import {
  parseMatchResult,
  parseRequirements,
  parseResumeAnalysis,
  parseResumeProfile,
  verificationBreakdownSchema,
  type WeeklyReport,
} from "@/lib/domain/schemas";
import { weekStart } from "@/lib/dates";
import { skillDisplayName, skillKey } from "@/lib/skills/match";
import { SKILLS_BY_SLUG } from "@/lib/skills/taxonomy";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import { buildWeeklyReport } from "@/server/reports/build";

const skillLabel = (value: string) =>
  SKILLS_BY_SLUG.get(value)?.name ?? skillDisplayName(skillKey(value), value);

export type AssistantMatch = {
  listingId: string;
  title: string;
  company: string;
  matchScore: number;
  verificationScore: number;
  verificationTier: string;
  deadline: string | null;
  applied: boolean;
  missingRequiredSkills: string[];
  missingPreferredSkills: string[];
  matchedRequiredSkills: string[];
  components: { label: string; earned: number; weight: number; explanation: string }[];
  recommendations: string[];
  explanation: string;
};

export type AssistantFocus = {
  listingId: string;
  title: string;
  company: string;
  status: string;
  location: string | null;
  deadline: string | null;
  postedAt: string | null;
  verificationScore: number;
  verificationTier: string;
  verificationReason: string | null;
  verificationComponents: { label: string; points: number; max: number; explanation: string }[];
  requiredSkills: string[];
  preferredSkills: string[];
  match: AssistantMatch | null;
};

export type AssistantContext = {
  generatedAt: string;
  profile: {
    name: string | null;
    school: string | null;
    major: string | null;
    graduationDate: string | null;
    careerGoal: string | null;
    strongMatchThreshold: number;
  };
  resume: {
    label: string;
    uploadedAt: string;
    skills: string[];
    certifications: string[];
    experience: string[];
    projects: string[];
    completeness: number | null;
    missing: string[];
    recommendations: string[];
  } | null;
  overview: Pick<
    WeeklyReport,
    "totals" | "applyNext" | "companiesWithEvidence" | "topSkills" | "recommendedSkills" | "notes"
  >;
  matches: AssistantMatch[];
  applications: {
    company: string;
    title: string;
    status: string;
    appliedOn: string | null;
    deadline: string | null;
  }[];
  skillsInProgress: { name: string; level: string }[];
  goals: { title: string; progress: number; targetDate: string | null }[];
  focus: AssistantFocus | null;
};

type MatchRow = {
  score: number;
  result: unknown;
  internship_listings: {
    id: string;
    title: string;
    company_name: string;
    verification_score: number;
    verification_tier: keyof typeof TIER_META;
    deadline: string | null;
  };
};

function toMatch(row: MatchRow, appliedIds: Set<string>): AssistantMatch {
  const result = parseMatchResult(row.result);
  const listing = row.internship_listings;
  return {
    listingId: listing.id,
    title: listing.title,
    company: listing.company_name,
    matchScore: row.score,
    verificationScore: listing.verification_score,
    verificationTier: TIER_META[listing.verification_tier].label,
    deadline: listing.deadline,
    applied: appliedIds.has(listing.id),
    missingRequiredSkills: (result?.missingRequiredSkills ?? []).map(skillLabel),
    missingPreferredSkills: (result?.missingPreferredSkills ?? []).map(skillLabel),
    matchedRequiredSkills: (result?.matchedRequiredSkills ?? []).map(skillLabel),
    components: (result?.components ?? []).map(({ label, earned, weight, explanation }) => ({
      label,
      earned,
      weight,
      explanation,
    })),
    recommendations: result?.recommendations ?? [],
    explanation: result?.explanation ?? `Match score ${row.score}/100.`,
  };
}

const MATCH_COLUMNS =
  "score, result, internship_listings!inner(id, title, company_name, verification_score, verification_tier, deadline, status)";

/**
 * Everything the assistant is allowed to know about a user, read from stored rows through the user's
 * own session (so row-level security applies). The assistant never sees anything that is not in here.
 */
export async function buildAssistantContext(
  client: AppSupabaseClient,
  userId: string,
  focusListingId: string | null,
  now: Date = new Date(),
): Promise<AssistantContext> {
  const [report, profileResult, resumeResult, matchResult, applicationResult, progressResult, goalResult] =
    await Promise.all([
      buildWeeklyReport(client, userId, weekStart(now), now),
      client
        .from("profiles")
        .select("full_name, school, major, graduation_date, career_goal, strong_match_threshold")
        .eq("id", userId)
        .maybeSingle(),
      client
        .from("resume_versions")
        .select("label, created_at, profile, analysis")
        .eq("user_id", userId)
        .eq("is_primary", true)
        .maybeSingle(),
      client
        .from("resume_matches")
        .select(MATCH_COLUMNS)
        .eq("user_id", userId)
        .eq("internship_listings.status", "active")
        .order("score", { ascending: false })
        .limit(10),
      client
        .from("applications")
        .select("listing_id, company_name, title, status, applied_at, deadline")
        .eq("user_id", userId)
        .order("updated_at", { ascending: false })
        .limit(40),
      client
        .from("user_skill_progress")
        .select("proficiency, status, skills!inner(name)")
        .eq("user_id", userId)
        .eq("status", "learning"),
      client
        .from("learning_goals")
        .select("title, progress, target_date")
        .eq("user_id", userId)
        .eq("status", "active")
        .limit(20),
    ]);
  for (const result of [
    profileResult,
    resumeResult,
    matchResult,
    applicationResult,
    progressResult,
    goalResult,
  ]) {
    if (result.error) throw new Error(`Could not load assistant data: ${result.error.message}`);
  }

  const applications = applicationResult.data ?? [];
  const appliedIds = new Set(
    applications
      .filter((application) => application.listing_id)
      .map((application) => application.listing_id as string),
  );
  const matches = (matchResult.data ?? []).map((row) => toMatch(row, appliedIds));

  let resume: AssistantContext["resume"] = null;
  if (resumeResult.data?.profile) {
    const profile = parseResumeProfile(resumeResult.data.profile);
    const analysis = parseResumeAnalysis(resumeResult.data.analysis);
    resume = {
      label: resumeResult.data.label,
      uploadedAt: resumeResult.data.created_at,
      skills: [
        ...new Set([
          ...profile.technicalSkills,
          ...profile.programmingLanguages,
          ...profile.operatingSystems,
          ...profile.tools,
        ]),
      ].slice(0, 80),
      certifications: profile.certifications.map((certification) => certification.name),
      experience: profile.experience.map((item) =>
        [item.title, item.organization].filter(Boolean).join(" at "),
      ),
      projects: profile.projects.map((project) => project.name),
      completeness: analysis?.completeness ?? null,
      missing: (analysis?.missing ?? []).map((item) => `${item.area}: ${item.detail}`),
      recommendations: analysis?.recommendations ?? [],
    };
  }

  let focus: AssistantFocus | null = null;
  if (focusListingId) {
    const [listingResult, checkResult, focusMatchResult] = await Promise.all([
      client
        .from("internship_listings")
        .select(
          "id, title, company_name, status, location, deadline, posted_at, verification_score, verification_tier, requirements",
        )
        .eq("id", focusListingId)
        .maybeSingle(),
      client
        .from("verification_checks")
        .select("score_breakdown")
        .eq("listing_id", focusListingId)
        .order("checked_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      client
        .from("resume_matches")
        .select(MATCH_COLUMNS)
        .eq("user_id", userId)
        .eq("listing_id", focusListingId)
        .maybeSingle(),
    ]);
    const listing = listingResult.data;
    if (listing) {
      const requirements = parseRequirements(listing.requirements);
      const breakdown = verificationBreakdownSchema.safeParse(checkResult.data?.score_breakdown);
      focus = {
        listingId: listing.id,
        title: listing.title,
        company: listing.company_name,
        status: listing.status,
        location: listing.location,
        deadline: listing.deadline,
        postedAt: listing.posted_at,
        verificationScore: listing.verification_score,
        verificationTier: TIER_META[listing.verification_tier].label,
        verificationReason: breakdown.success ? breakdown.data.tierReason : null,
        verificationComponents: breakdown.success
          ? breakdown.data.components.map(({ label, points, max, explanation }) => ({
              label,
              points,
              max,
              explanation,
            }))
          : [],
        requiredSkills: requirements.requiredSkills.map(skillLabel),
        preferredSkills: requirements.preferredSkills.map(skillLabel),
        match: focusMatchResult.data ? toMatch(focusMatchResult.data, appliedIds) : null,
      };
    }
  }

  const profile = profileResult.data;
  return {
    generatedAt: now.toISOString(),
    profile: {
      name: profile?.full_name ?? null,
      school: profile?.school ?? null,
      major: profile?.major ?? null,
      graduationDate: profile?.graduation_date ?? null,
      careerGoal: profile?.career_goal ?? null,
      strongMatchThreshold: profile?.strong_match_threshold ?? 70,
    },
    resume,
    overview: {
      totals: report.totals,
      applyNext: report.applyNext,
      companiesWithEvidence: report.companiesWithEvidence,
      topSkills: report.topSkills,
      recommendedSkills: report.recommendedSkills,
      notes: report.notes,
    },
    matches,
    applications: applications.map((application) => ({
      company: application.company_name,
      title: application.title,
      status: APPLICATION_STATUS_LABELS[application.status],
      appliedOn: application.applied_at,
      deadline: application.deadline,
    })),
    skillsInProgress: (progressResult.data ?? []).map((row) => ({
      name: row.skills.name,
      level: PROFICIENCY_LABELS[row.proficiency] ?? "Not started",
    })),
    goals: (goalResult.data ?? []).map((goal) => ({
      title: goal.title,
      progress: goal.progress,
      targetDate: goal.target_date,
    })),
    focus,
  };
}

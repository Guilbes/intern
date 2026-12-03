import "server-only";
import { CATEGORY_LABELS, SUBMITTED_STATUSES, TIER_META, type Row } from "@/lib/domain/enums";
import { parseMatchResult, type ReportListing, type WeeklyReport } from "@/lib/domain/schemas";
import { addDays } from "@/lib/dates";
import { toJson } from "@/lib/supabase/json";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import { recommendationReason } from "@/server/roadmap/priorities";
import { getRoadmap } from "@/server/roadmap/service";

type ListingSummary = Pick<
  Row<"internship_listings">,
  | "id"
  | "title"
  | "company_name"
  | "category"
  | "verification_score"
  | "verification_tier"
  | "first_seen_at"
  | "status"
>;

const LISTING_COLUMNS =
  "id, title, company_name, category, verification_score, verification_tier, first_seen_at, status";
const VERIFIED_TIERS = ["verified_recent_hire", "verified_active_posting"] as const;

function toReportListing(listing: ListingSummary, matchScore: number | null, reason: string): ReportListing {
  return {
    id: listing.id,
    title: listing.title,
    company: listing.company_name,
    category: CATEGORY_LABELS[listing.category],
    verificationScore: listing.verification_score,
    tier: TIER_META[listing.verification_tier].label,
    matchScore,
    reason,
  };
}

/**
 * Assemble the weekly report for one user from stored data only. Nothing in it is generated
 * text about the outside world: every line traces back to a listing, a match or an evidence row.
 */
export async function buildWeeklyReport(
  client: AppSupabaseClient,
  userId: string,
  weekStartDate: string,
  now: Date = new Date(),
): Promise<WeeklyReport> {
  const since = addDays(now, -7).toISOString();
  const { data: profile, error: profileError } = await client
    .from("profiles")
    .select("preferred_categories, strong_match_threshold")
    .eq("id", userId)
    .maybeSingle();
  if (profileError) throw new Error(`Could not load profile: ${profileError.message}`);
  const categories = profile?.preferred_categories ?? [];
  const threshold = profile?.strong_match_threshold ?? 70;

  const scoped = <T extends { in: (column: "category", values: typeof categories) => T }>(query: T): T =>
    categories.length > 0 ? query.in("category", categories) : query;

  const [
    newResult,
    verifiedResult,
    matchResult,
    activeCount,
    verifiedCount,
    expiredCount,
    evidenceResult,
    applicationResult,
    roadmap,
  ] = await Promise.all([
    scoped(
      client
        .from("internship_listings")
        .select(LISTING_COLUMNS)
        .eq("status", "active")
        .gte("first_seen_at", since),
    )
      .order("verification_score", { ascending: false })
      .limit(12),
    scoped(
      client
        .from("internship_listings")
        .select(LISTING_COLUMNS)
        .eq("status", "active")
        .in("verification_tier", [...VERIFIED_TIERS]),
    )
      .order("verification_score", { ascending: false })
      .limit(8),
    client
      .from("resume_matches")
      .select(`score, result, internship_listings!inner(${LISTING_COLUMNS})`)
      .eq("user_id", userId)
      .eq("internship_listings.status", "active")
      .neq("internship_listings.verification_tier", "stale_or_suspicious")
      .order("score", { ascending: false })
      .limit(40),
    scoped(
      client.from("internship_listings").select("id", { count: "exact", head: true }).eq("status", "active"),
    ),
    scoped(
      client
        .from("internship_listings")
        .select("id", { count: "exact", head: true })
        .eq("status", "active")
        .in("verification_tier", [...VERIFIED_TIERS]),
    ),
    client
      .from("internship_listings")
      .select("id", { count: "exact", head: true })
      .neq("status", "active")
      .gte("closed_at", since),
    client
      .from("hiring_evidence")
      .select(
        "company_id, evidence_type, confidence, demonstrates, source_url, collected_at, companies!inner(name)",
      )
      .in("confidence", ["high", "medium"])
      .neq("evidence_type", "active_official_postings")
      .or("link_ok.is.null,link_ok.eq.true")
      .gte("collected_at", addDays(now, -60).toISOString())
      .order("collected_at", { ascending: false })
      .limit(60),
    client.from("applications").select("listing_id, status").eq("user_id", userId),
    getRoadmap(client, userId),
  ]);
  for (const result of [
    newResult,
    verifiedResult,
    matchResult,
    activeCount,
    verifiedCount,
    expiredCount,
    evidenceResult,
    applicationResult,
  ]) {
    if (result.error) throw new Error(`Could not build weekly report: ${result.error.message}`);
  }

  const matches = matchResult.data ?? [];
  const scoreByListing = new Map(matches.map((match) => [match.internship_listings.id, match.score]));
  const appliedListingIds = new Set(
    (applicationResult.data ?? [])
      .filter((application) => application.listing_id && SUBMITTED_STATUSES.includes(application.status))
      .map((application) => application.listing_id as string),
  );

  const newInternships = (newResult.data ?? []).map((listing) =>
    toReportListing(
      listing,
      scoreByListing.get(listing.id) ?? null,
      `First seen this week. ${TIER_META[listing.verification_tier].label}.`,
    ),
  );
  const bestVerified = (verifiedResult.data ?? []).map((listing) =>
    toReportListing(
      listing,
      scoreByListing.get(listing.id) ?? null,
      `Verification score ${listing.verification_score}/100.`,
    ),
  );
  const bestMatches = matches.slice(0, 8).map((match) => {
    const parsed = parseMatchResult(match.result);
    return toReportListing(
      match.internship_listings,
      match.score,
      parsed?.explanation ?? `Match score ${match.score}/100.`,
    );
  });
  const applyNext = matches
    .filter(
      (match) =>
        match.score >= threshold - 10 &&
        (VERIFIED_TIERS as readonly string[]).includes(match.internship_listings.verification_tier) &&
        !appliedListingIds.has(match.internship_listings.id),
    )
    .slice(0, 5)
    .map((match) =>
      toReportListing(
        match.internship_listings,
        match.score,
        `Match ${match.score}/100 and ${TIER_META[match.internship_listings.verification_tier].label.toLowerCase()} (verification ${match.internship_listings.verification_score}/100).`,
      ),
    );

  const byCompany = new Map<string, WeeklyReport["companiesWithEvidence"][number]>();
  for (const evidence of evidenceResult.data ?? []) {
    const existing = byCompany.get(evidence.company_id);
    if (existing) {
      existing.evidenceCount += 1;
      if (evidence.confidence === "high" && existing.confidence !== "high") {
        Object.assign(existing, {
          strongest: evidence.demonstrates,
          sourceUrl: evidence.source_url,
          confidence: "high",
        });
      }
    } else {
      byCompany.set(evidence.company_id, {
        company: evidence.companies.name,
        evidenceCount: 1,
        strongest: evidence.demonstrates,
        sourceUrl: evidence.source_url,
        confidence: evidence.confidence,
      });
    }
  }

  const demanded = roadmap.skills
    .filter((skill) => skill.listingCount > 0)
    .sort((a, b) => b.listingCount - a.listingCount);
  const notes: string[] = [];
  if (!roadmap.hasResume)
    notes.push(
      "No primary resume is set, so match scores and skill gaps could not be calculated. Upload a resume in the Resume Center.",
    );
  if (byCompany.size === 0)
    notes.push(
      "No medium- or high-confidence hiring evidence was collected in the last 60 days. That means it is unavailable, not that companies are not hiring.",
    );
  if (newInternships.length === 0) notes.push("No new in-scope internships were discovered this week.");

  return {
    weekStart: weekStartDate,
    generatedAt: now.toISOString(),
    totals: {
      newListings: newInternships.length,
      activeListings: activeCount.count ?? 0,
      verifiedListings: verifiedCount.count ?? 0,
      matchingListings: matches.filter((match) => match.score >= threshold).length,
      expiredThisWeek: expiredCount.count ?? 0,
    },
    newInternships,
    bestVerified,
    bestMatches,
    companiesWithEvidence: [...byCompany.values()]
      .sort((a, b) => b.evidenceCount - a.evidenceCount)
      .slice(0, 8),
    topSkills: demanded.slice(0, 10).map((skill) => ({
      name: skill.name,
      slug: skill.slug,
      listingCount: skill.listingCount,
      haveIt: skill.onResume || skill.status === "completed",
    })),
    recommendedSkills: roadmap.recommended.slice(0, 5).map((skill) => ({
      name: skill.name,
      slug: skill.slug,
      reason: recommendationReason(skill, roadmap.totalListings),
    })),
    applyNext,
    notes,
  };
}

export async function saveWeeklyReport(
  admin: AppSupabaseClient,
  userId: string,
  report: WeeklyReport,
  runId: string | null,
): Promise<string> {
  const { data, error } = await admin
    .from("weekly_reports")
    .upsert(
      {
        user_id: userId,
        week_start: report.weekStart,
        run_id: runId,
        report: toJson(report),
        generated_at: report.generatedAt,
      },
      { onConflict: "user_id,week_start" },
    )
    .select("id")
    .single();
  if (error) throw new Error(`Could not save weekly report: ${error.message}`);
  return data.id;
}

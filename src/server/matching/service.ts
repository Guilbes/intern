import "server-only";
import { parseRequirements, parseResumeProfile } from "@/lib/domain/schemas";
import { toJson } from "@/lib/supabase/json";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import { chunk } from "@/lib/utils";
import { buildCandidateProfile, type CandidateProfile } from "./candidate";
import { computeMatch } from "./score";

export type StrongMatch = {
  listingId: string;
  title: string;
  companyName: string;
  score: number;
  isNew: boolean;
};

export type MatchRunResult =
  | { status: "no_resume"; computed: 0; strong: [] }
  | { status: "ok"; computed: number; strong: StrongMatch[]; threshold: number };

const PAGE_SIZE = 500;

/** The signed-in user's comparable profile, built from their primary resume and preferences. */
export async function loadCandidate(
  client: AppSupabaseClient,
  userId: string,
  now: Date,
): Promise<{ candidate: CandidateProfile; resumeVersionId: string; threshold: number } | null> {
  const [profileResult, resumeResult] = await Promise.all([
    client.from("profiles").select("*").eq("id", userId).maybeSingle(),
    client
      .from("resume_versions")
      .select("id, profile, raw_text")
      .eq("user_id", userId)
      .eq("is_primary", true)
      .eq("parse_status", "parsed")
      .maybeSingle(),
  ]);
  if (profileResult.error) throw new Error(`Could not load profile: ${profileResult.error.message}`);
  if (resumeResult.error) throw new Error(`Could not load resume: ${resumeResult.error.message}`);
  const profile = profileResult.data;
  const resume = resumeResult.data;
  if (!profile || !resume) return null;

  const candidate = buildCandidateProfile(
    parseResumeProfile(resume.profile),
    resume.raw_text ?? "",
    {
      degreeLevel: profile.degree_level,
      major: profile.major,
      graduationDate: profile.graduation_date,
      location: profile.location,
      preferredLocations: profile.preferred_locations,
      preferredArrangements: profile.preferred_arrangements,
      workAuthorization: profile.work_authorization,
    },
    now,
  );
  return { candidate, resumeVersionId: resume.id, threshold: profile.strong_match_threshold };
}

/**
 * Recalculate the user's match against every active listing using their current primary resume.
 * Works with the user's own client (RLS applies) or with the service client inside the pipeline.
 */
export async function recomputeMatchesForUser(
  client: AppSupabaseClient,
  userId: string,
  now: Date = new Date(),
): Promise<MatchRunResult> {
  const loaded = await loadCandidate(client, userId, now);
  if (!loaded) return { status: "no_resume", computed: 0, strong: [] };
  const { candidate, resumeVersionId, threshold } = loaded;
  const recentCutoff = now.getTime() - 8 * 86_400_000;

  let computed = 0;
  const strong: StrongMatch[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data: listings, error } = await client
      .from("internship_listings")
      .select(
        "id, title, company_name, category, location, arrangement, requirements, first_seen_at, verification_tier",
      )
      .eq("status", "active")
      .order("id")
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(`Could not load listings: ${error.message}`);
    if (!listings || listings.length === 0) break;

    const rows = listings.map((listing) => {
      const result = computeMatch(
        {
          title: listing.title,
          companyName: listing.company_name,
          category: listing.category,
          location: listing.location,
          arrangement: listing.arrangement,
          requirements: parseRequirements(listing.requirements),
        },
        candidate,
        now,
      );
      const requiredTotal = result.matchedRequiredSkills.length + result.missingRequiredSkills.length;
      if (result.score >= threshold && listing.verification_tier !== "stale_or_suspicious") {
        strong.push({
          listingId: listing.id,
          title: listing.title,
          companyName: listing.company_name,
          score: result.score,
          isNew: new Date(listing.first_seen_at).getTime() >= recentCutoff,
        });
      }
      return {
        user_id: userId,
        listing_id: listing.id,
        resume_version_id: resumeVersionId,
        score: result.score,
        required_coverage:
          requiredTotal > 0 ? Number((result.matchedRequiredSkills.length / requiredTotal).toFixed(3)) : null,
        result: toJson(result),
        computed_at: now.toISOString(),
      };
    });
    for (const batch of chunk(rows, 200)) {
      const { error: upsertError } = await client
        .from("resume_matches")
        .upsert(batch, { onConflict: "user_id,listing_id" });
      if (upsertError) throw new Error(`Could not store match results: ${upsertError.message}`);
    }
    computed += rows.length;
    if (listings.length < PAGE_SIZE) break;
  }

  strong.sort((a, b) => b.score - a.score);
  return { status: "ok", computed, strong, threshold };
}

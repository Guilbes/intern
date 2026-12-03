import "server-only";
import { z } from "zod";
import {
  INTERNSHIP_CATEGORIES,
  VERIFICATION_TIERS,
  WORK_ARRANGEMENTS,
  type ApplicationStatus,
  type Row,
} from "@/lib/domain/enums";
import {
  parseMatchResult,
  parseRequirements,
  verificationBreakdownSchema,
  suspiciousFlagSchema,
} from "@/lib/domain/schemas";
import type { AppSupabaseClient } from "@/lib/supabase/server";

export const PAGE_SIZE = 25;

export const listingFiltersSchema = z.object({
  q: z.string().trim().max(120).optional().catch(undefined),
  category: z.enum(INTERNSHIP_CATEGORIES).optional().catch(undefined),
  tier: z.enum(VERIFICATION_TIERS).optional().catch(undefined),
  arrangement: z.enum(WORK_ARRANGEMENTS).optional().catch(undefined),
  skill: z
    .string()
    .regex(/^[a-z0-9-]{1,60}$/)
    .optional()
    .catch(undefined),
  show: z.enum(["active", "all"]).default("active").catch("active"),
  sort: z.enum(["verification", "match", "newest", "deadline"]).default("verification").catch("verification"),
  page: z.coerce.number().int().min(1).max(500).default(1).catch(1),
});
export type ListingFilters = z.infer<typeof listingFiltersSchema>;

export type ListingListItem = Pick<
  Row<"internship_listings">,
  | "id"
  | "title"
  | "company_name"
  | "category"
  | "location"
  | "arrangement"
  | "status"
  | "posted_at"
  | "first_seen_at"
  | "deadline"
  | "verification_tier"
  | "verification_score"
  | "last_verified_at"
  | "source_name"
  | "source_type"
  | "repost_count"
> & { matchScore: number | null; applicationStatus: ApplicationStatus | null };

const LIST_COLUMNS =
  "id, title, company_name, category, location, arrangement, status, posted_at, first_seen_at, deadline, verification_tier, verification_score, last_verified_at, source_name, source_type, repost_count";

/**
 * Listings for the signed-in user. Match scores and application status come along through RLS:
 * the embedded tables only ever contain the caller's own rows.
 */
export async function listListings(
  client: AppSupabaseClient,
  userId: string,
  filters: ListingFilters,
): Promise<{ rows: ListingListItem[]; total: number }> {
  const from = (filters.page - 1) * PAGE_SIZE;
  const { data: dismissed, error: dismissedError } = await client
    .from("dismissed_listings")
    .select("listing_id")
    .eq("user_id", userId);
  if (dismissedError) throw new Error(`Could not load dismissed listings: ${dismissedError.message}`);
  const dismissedIds = (dismissed ?? []).map((row) => row.listing_id);

  let skillId: string | null = null;
  if (filters.skill) {
    const { data: skill } = await client.from("skills").select("id").eq("slug", filters.skill).maybeSingle();
    if (!skill) return { rows: [], total: 0 };
    skillId = skill.id;
  }

  const sortByMatch = filters.sort === "match";
  const select = `${LIST_COLUMNS}, resume_matches${sortByMatch ? "!inner" : ""}(score), applications(status)${skillId ? ", listing_skills!inner(skill_id)" : ""}`;
  let query = client.from("internship_listings").select(select, { count: "exact" });

  if (filters.show === "active") query = query.eq("status", "active");
  if (filters.category) query = query.eq("category", filters.category);
  if (filters.tier) query = query.eq("verification_tier", filters.tier);
  if (filters.arrangement) query = query.eq("arrangement", filters.arrangement);
  if (filters.q) query = query.textSearch("search", filters.q, { type: "websearch", config: "english" });
  if (skillId) query = query.eq("listing_skills.skill_id", skillId);
  if (dismissedIds.length > 0) query = query.not("id", "in", `(${dismissedIds.join(",")})`);

  switch (filters.sort) {
    case "match":
      query = query.order("score", { referencedTable: "resume_matches", ascending: false });
      break;
    case "newest":
      query = query.order("first_seen_at", { ascending: false });
      break;
    case "deadline":
      query = query.not("deadline", "is", null).order("deadline", { ascending: true });
      break;
    case "verification":
      query = query
        .order("verification_score", { ascending: false })
        .order("posted_at", { ascending: false, nullsFirst: false });
      break;
  }

  const { data, count, error } = await query.order("id").range(from, from + PAGE_SIZE - 1);
  if (error) throw new Error(`Could not load internships: ${error.message}`);

  type Joined = Omit<ListingListItem, "matchScore" | "applicationStatus"> & {
    resume_matches: Array<{ score: number }>;
    applications: Array<{ status: ApplicationStatus }>;
  };
  const rows = ((data ?? []) as unknown as Joined[]).map(({ resume_matches, applications, ...listing }) => ({
    ...listing,
    matchScore: resume_matches[0]?.score ?? null,
    applicationStatus: applications[0]?.status ?? null,
  }));
  // PostgREST cannot order parent rows by a to-many child, so the match sort is finished here.
  if (sortByMatch) rows.sort((a, b) => (b.matchScore ?? -1) - (a.matchScore ?? -1));
  return { rows, total: count ?? 0 };
}

const checkBreakdownSchema = verificationBreakdownSchema.extend({ linkReason: z.string().optional() });

export async function getListingDetail(client: AppSupabaseClient, userId: string, listingId: string) {
  const { data: listing, error } = await client
    .from("internship_listings")
    .select("*, companies(*)")
    .eq("id", listingId)
    .maybeSingle();
  if (error) throw new Error(`Could not load internship: ${error.message}`);
  if (!listing) return null;

  const [checks, evidence, sources, match, application, dismissed] = await Promise.all([
    client
      .from("verification_checks")
      .select("*")
      .eq("listing_id", listingId)
      .order("checked_at", { ascending: false })
      .limit(12),
    client
      .from("hiring_evidence")
      .select("*")
      .eq("company_id", listing.company_id)
      .order("confidence")
      .order("collected_at", { ascending: false })
      .limit(30),
    client.from("listing_sources").select("*").eq("listing_id", listingId).order("first_seen_at"),
    client
      .from("resume_matches")
      .select("score, result, computed_at, resume_versions(label)")
      .eq("user_id", userId)
      .eq("listing_id", listingId)
      .maybeSingle(),
    client
      .from("applications")
      .select("id, status")
      .eq("user_id", userId)
      .eq("listing_id", listingId)
      .maybeSingle(),
    client
      .from("dismissed_listings")
      .select("listing_id")
      .eq("user_id", userId)
      .eq("listing_id", listingId)
      .maybeSingle(),
  ]);
  for (const result of [checks, evidence, sources, match, application, dismissed]) {
    if (result.error) throw new Error(`Could not load internship details: ${result.error.message}`);
  }

  const history = (checks.data ?? []).map((check) => {
    const breakdown = checkBreakdownSchema.safeParse(check.score_breakdown);
    const flags = z.array(suspiciousFlagSchema).safeParse(check.suspicious_flags);
    return {
      ...check,
      breakdown: breakdown.success ? breakdown.data : null,
      flags: flags.success ? flags.data : [],
    };
  });

  return {
    listing,
    company: listing.companies,
    requirements: parseRequirements(listing.requirements),
    latestCheck: history[0] ?? null,
    history,
    evidence: evidence.data ?? [],
    sources: sources.data ?? [],
    match: match.data
      ? {
          score: match.data.score,
          computedAt: match.data.computed_at,
          resumeLabel: match.data.resume_versions?.label ?? null,
          result: parseMatchResult(match.data.result),
        }
      : null,
    application: application.data,
    dismissed: Boolean(dismissed.data),
  };
}

export type ListingDetail = NonNullable<Awaited<ReturnType<typeof getListingDetail>>>;

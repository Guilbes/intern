import "server-only";
import { createHash } from "node:crypto";
import type { Insert, Row } from "@/lib/domain/enums";
import type { ListingRequirements } from "@/lib/domain/schemas";
import { resolveSkill } from "@/lib/skills/match";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import { toJson } from "@/lib/supabase/json";
import { errorMessage, mapWithConcurrency } from "@/lib/utils";
import { isAiConfigured } from "@/server/ai/client";
import { extractRequirementsWithAi } from "@/server/ai/extractors";
import type { CompanyRow } from "./companies";
import {
  buildDedupeKey,
  canonicalizeUrl,
  classifyCategory,
  detectArrangement,
  isInternshipTitle,
  normalizeLocation,
  normalizeTitle,
  parseAtsUrl,
} from "./normalize";
import { extractRequirementsHeuristically } from "./requirements";
import type { RawPosting } from "./sources/types";

type ListingRow = Row<"internship_listings">;

export type IngestStats = {
  considered: number;
  relevant: number;
  created: number;
  updated: number;
  reposts: number;
  reopened: number;
};

function hashContent(posting: RawPosting): string {
  return createHash("sha256")
    .update(`${posting.title}\n${posting.location ?? ""}\n${posting.descriptionText}`)
    .digest("hex");
}

async function extractRequirements(
  title: string,
  description: string,
): Promise<{ requirements: ListingRequirements; method: "llm" | "heuristic" }> {
  if (isAiConfigured() && description.trim().length >= 200) {
    try {
      return { requirements: await extractRequirementsWithAi(title, description), method: "llm" };
    } catch (error) {
      console.warn(
        "AI requirement extraction failed; using keyword extraction instead:",
        errorMessage(error),
      );
    }
  }
  return { requirements: extractRequirementsHeuristically(description), method: "heuristic" };
}

let skillIdCache: Map<string, string> | null = null;

async function loadSkillIds(admin: AppSupabaseClient): Promise<Map<string, string>> {
  if (skillIdCache) return skillIdCache;
  const { data, error } = await admin.from("skills").select("id, slug");
  if (error) throw new Error(`Could not load the skill catalog: ${error.message}`);
  skillIdCache = new Map((data ?? []).map((skill) => [skill.slug, skill.id]));
  return skillIdCache;
}

/** Replace the listing's skill links so roadmap demand counts stay in sync with its requirements. */
async function syncListingSkills(
  admin: AppSupabaseClient,
  listingId: string,
  requirements: ListingRequirements,
): Promise<void> {
  const skillIds = await loadSkillIds(admin);
  const rows = new Map<string, Insert<"listing_skills">>();
  const add = (names: string[], level: "required" | "preferred") => {
    for (const name of names) {
      const slug = resolveSkill(name);
      const skillId = slug ? skillIds.get(slug) : undefined;
      if (skillId && !rows.has(skillId))
        rows.set(skillId, { listing_id: listingId, skill_id: skillId, level });
    }
  };
  add([...requirements.requiredSkills, ...requirements.requiredCertifications], "required");
  add([...requirements.preferredSkills, ...requirements.preferredCertifications], "preferred");

  const { error: deleteError } = await admin.from("listing_skills").delete().eq("listing_id", listingId);
  if (deleteError) throw new Error(`Could not reset listing skills: ${deleteError.message}`);
  if (rows.size > 0) {
    const { error } = await admin.from("listing_skills").insert([...rows.values()]);
    if (error) throw new Error(`Could not store listing skills: ${error.message}`);
  }
}

function dedupeKeyFor(posting: RawPosting): string {
  const ats = parseAtsUrl(posting.url);
  if (posting.sourceType === "company_ats" && ats) {
    return buildDedupeKey({
      ats: { ...ats, jobId: posting.externalId },
      companyName: posting.companyName,
      title: posting.title,
      location: posting.location,
    });
  }
  if (posting.sourceType === "government_board") {
    return buildDedupeKey({
      externalSource: { name: posting.sourceName, id: posting.externalId },
      companyName: posting.companyName,
      title: posting.title,
      location: posting.location,
    });
  }
  return buildDedupeKey({
    companyName: posting.companyName,
    title: posting.title,
    location: posting.location,
  });
}

/**
 * Store postings for one company. Guarantees:
 *  - only in-scope internships are kept;
 *  - a posting is never stored twice (unique dedupe key, plus merging of job-board copies into the official listing);
 *  - a role that returns after being closed is counted as a repost rather than as a fresh listing.
 */
export async function ingestPostings(
  admin: AppSupabaseClient,
  company: CompanyRow,
  postings: readonly RawPosting[],
): Promise<{ stats: IngestStats; seenDedupeKeys: string[]; newListingIds: string[] }> {
  const stats: IngestStats = {
    considered: postings.length,
    relevant: 0,
    created: 0,
    updated: 0,
    reposts: 0,
    reopened: 0,
  };
  const now = new Date().toISOString();

  const candidates = postings
    .filter((posting) => posting.internshipHint || isInternshipTitle(posting.title))
    .map((posting) => ({ posting, category: classifyCategory(posting.title, posting.descriptionText) }))
    .filter(
      (item): item is { posting: RawPosting; category: NonNullable<ReturnType<typeof classifyCategory>> } =>
        item.category !== null,
    )
    .map((item) => ({
      ...item,
      dedupeKey: dedupeKeyFor(item.posting),
      normalizedTitle: normalizeTitle(item.posting.title),
    }));
  stats.relevant = candidates.length;
  if (candidates.length === 0) return { stats, seenDedupeKeys: [], newListingIds: [] };

  const { data: companyListings, error: loadError } = await admin
    .from("internship_listings")
    .select(
      "id, dedupe_key, normalized_title, location, status, repost_count, content_hash, posted_at, source_type, closed_at",
    )
    .eq("company_id", company.id);
  if (loadError) throw new Error(`Could not load existing listings: ${loadError.message}`);
  const existing = companyListings ?? [];
  const byKey = new Map(existing.map((listing) => [listing.dedupe_key, listing]));

  const seenDedupeKeys: string[] = [];
  const newListingIds: string[] = [];

  await mapWithConcurrency(candidates, 4, async ({ posting, category, dedupeKey, normalizedTitle }) => {
    const contentHash = hashContent(posting);
    const sourceUrl = canonicalizeUrl(posting.url) ?? posting.url;
    const isOfficial =
      posting.sourceType === "company_ats" ||
      posting.sourceType === "company_site" ||
      posting.sourceType === "government_board";

    // A job-board copy of a role we already hold from the official feed is recorded as another sighting, not a new listing.
    const sameRole = existing.find(
      (listing) =>
        listing.normalized_title === normalizedTitle &&
        listing.status === "active" &&
        (!posting.location ||
          !listing.location ||
          normalizeLocation(listing.location) === normalizeLocation(posting.location)),
    );
    const current = byKey.get(dedupeKey) ?? (!isOfficial ? sameRole : undefined);

    if (current) {
      seenDedupeKeys.push(current.dedupe_key);
      const isSameSource = current.dedupe_key === dedupeKey;
      const update: Partial<Insert<"internship_listings">> = { last_seen_at: now };
      if (isSameSource) {
        if (current.status !== "active") {
          update.status = "active";
          update.closed_at = null;
          update.repost_count = current.repost_count + 1;
          stats.reopened += 1;
        } else if (posting.postedAt && current.posted_at) {
          // An official feed that moves the posting date forward by weeks has refreshed (reposted) the role.
          const jumpDays =
            (new Date(posting.postedAt).getTime() - new Date(current.posted_at).getTime()) / 86_400_000;
          if (jumpDays > 21) {
            update.repost_count = current.repost_count + 1;
            update.posted_at = posting.postedAt;
            stats.reposts += 1;
          }
        }
        if (current.content_hash !== contentHash && posting.hasFullDescription) {
          const { requirements, method } = await extractRequirements(posting.title, posting.descriptionText);
          Object.assign(update, {
            title: posting.title,
            normalized_title: normalizedTitle,
            description: posting.descriptionText,
            location: posting.location,
            arrangement:
              posting.arrangementHint ?? detectArrangement(posting.location, posting.descriptionText),
            requirements: toJson(requirements),
            requirements_method: method,
            content_hash: contentHash,
            compensation: posting.compensation,
            deadline: posting.deadline,
          });
          await syncListingSkills(admin, current.id, requirements);
        }
        stats.updated += 1;
      }
      const { error: updateError } = await admin
        .from("internship_listings")
        .update(update)
        .eq("id", current.id);
      if (updateError) throw new Error(`Could not update listing: ${updateError.message}`);
      const { error: sourceError } = await admin
        .from("listing_sources")
        .upsert(
          {
            listing_id: current.id,
            source_url: sourceUrl,
            source_name: posting.sourceName,
            source_type: posting.sourceType,
            last_seen_at: now,
          },
          { onConflict: "listing_id,source_url" },
        );
      if (sourceError) throw new Error(`Could not record listing source: ${sourceError.message}`);
      return;
    }

    // New listing. If the same role existed before and was closed, this is a repost.
    const previous = existing.filter(
      (listing) => listing.normalized_title === normalizedTitle && listing.status !== "active",
    );
    const repostCount =
      previous.length > 0 ? Math.max(...previous.map((listing) => listing.repost_count)) + 1 : 0;
    if (repostCount > 0) stats.reposts += 1;

    const { requirements, method } = await extractRequirements(posting.title, posting.descriptionText);
    const { data: inserted, error: insertError } = await admin
      .from("internship_listings")
      .upsert(
        {
          company_id: company.id,
          company_name: company.name,
          title: posting.title.slice(0, 300),
          normalized_title: normalizedTitle,
          category,
          description: posting.descriptionText,
          location: posting.location,
          arrangement:
            posting.arrangementHint ?? detectArrangement(posting.location, posting.descriptionText),
          source_type: posting.sourceType,
          source_name: posting.sourceName,
          source_url: sourceUrl,
          official_url: isOfficial ? sourceUrl : null,
          apply_url: posting.applyUrl,
          external_id: posting.externalId,
          dedupe_key: dedupeKey,
          posted_at: posting.postedAt,
          posted_at_source: posting.postedAt ? posting.postedAtSource : "unknown",
          deadline: posting.deadline,
          compensation: posting.compensation,
          requirements: toJson(requirements),
          requirements_method: method,
          content_hash: contentHash,
          repost_count: repostCount,
          first_seen_at: now,
          last_seen_at: now,
        },
        { onConflict: "dedupe_key", ignoreDuplicates: true },
      )
      .select("id")
      .maybeSingle();
    if (insertError) throw new Error(`Could not store listing: ${insertError.message}`);
    seenDedupeKeys.push(dedupeKey);
    if (!inserted) return; // a concurrent worker stored the same listing first

    stats.created += 1;
    newListingIds.push(inserted.id);
    const { error: sourceError } = await admin
      .from("listing_sources")
      .insert({
        listing_id: inserted.id,
        source_url: sourceUrl,
        source_name: posting.sourceName,
        source_type: posting.sourceType,
      });
    if (sourceError) throw new Error(`Could not record listing source: ${sourceError.message}`);
    await syncListingSkills(admin, inserted.id, requirements);
  });

  return { stats, seenDedupeKeys, newListingIds };
}

/**
 * After a successful read of a company's official feed, any of its feed-sourced listings that are
 * no longer present have been taken down. They are closed, never deleted, so history is preserved.
 */
export async function closeListingsMissingFromFeed(
  admin: AppSupabaseClient,
  companyId: string,
  sourceName: string,
  seenDedupeKeys: readonly string[],
): Promise<Array<Pick<ListingRow, "id" | "title" | "company_name">>> {
  const { data: active, error } = await admin
    .from("internship_listings")
    .select("id, title, company_name, dedupe_key")
    .eq("company_id", companyId)
    .eq("source_type", "company_ats")
    .eq("source_name", sourceName)
    .eq("status", "active");
  if (error) throw new Error(`Could not load active listings: ${error.message}`);
  const seen = new Set(seenDedupeKeys);
  const missing = (active ?? []).filter((listing) => !seen.has(listing.dedupe_key));
  if (missing.length === 0) return [];
  const { error: updateError } = await admin
    .from("internship_listings")
    .update({
      status: "closed",
      closed_at: new Date().toISOString(),
      verification_tier: "stale_or_suspicious",
    })
    .in(
      "id",
      missing.map((listing) => listing.id),
    );
  if (updateError) throw new Error(`Could not close removed listings: ${updateError.message}`);
  return missing.map(({ id, title, company_name }) => ({ id, title, company_name }));
}

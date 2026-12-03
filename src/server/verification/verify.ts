import "server-only";
import type { Row, VerificationTier } from "@/lib/domain/enums";
import { toJson } from "@/lib/supabase/json";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import { mapWithConcurrency } from "@/lib/utils";
import { safeFetch } from "@/server/http/safe-fetch";
import type { CompanyRow } from "@/server/research/companies";
import { normalizeTitle } from "@/server/research/normalize";
import { fetchAtsFeed } from "@/server/research/sources/ats";
import { summarizeEvidence, type EvidenceRecord } from "./evidence-rules";
import { detectSuspiciousFlags } from "./flags";
import { classifyLink } from "./link-classifier";
import { computeVerification } from "./scoring";

type ListingRow = Row<"internship_listings">;

export type VerificationChange = {
  listingId: string;
  title: string;
  companyName: string;
  previousTier: VerificationTier;
  tier: VerificationTier;
  becameInactive: boolean;
};

type FeedSnapshot = { ids: Set<string>; titles: Set<string> } | null;

/** One read of each company's official feed per batch, shared by all of its listings. */
async function loadFeeds(companies: readonly CompanyRow[]): Promise<Map<string, FeedSnapshot>> {
  const feeds = new Map<string, FeedSnapshot>();
  await mapWithConcurrency(companies, 4, async (company) => {
    if (!company.ats_provider || !company.ats_board_token) {
      feeds.set(company.id, null);
      return;
    }
    const feed = await fetchAtsFeed(company.ats_provider, company.ats_board_token, company.name);
    feeds.set(
      company.id,
      feed.status === "ok"
        ? {
            ids: new Set(feed.postings.map((posting) => posting.externalId)),
            titles: new Set(feed.postings.map((posting) => normalizeTitle(posting.title))),
          }
        : null,
    );
  });
  return feeds;
}

/**
 * Re-verify a batch of listings: check the application link, confirm presence in the official
 * feed, look for warning signs, fold in stored hiring evidence, then append a verification
 * record. Earlier records are never modified.
 */
export async function verifyListings(
  admin: AppSupabaseClient,
  listings: readonly ListingRow[],
  runId: string | null,
): Promise<{ changes: VerificationChange[]; verified: number; closed: number }> {
  if (listings.length === 0) return { changes: [], verified: 0, closed: 0 };
  const now = new Date();
  const companyIds = [...new Set(listings.map((listing) => listing.company_id))];
  const listingIds = listings.map((listing) => listing.id);

  const [companiesResult, evidenceResult, sourcesResult] = await Promise.all([
    admin.from("companies").select("*").in("id", companyIds),
    admin
      .from("hiring_evidence")
      .select("company_id, evidence_type, confidence, published_at, collected_at, link_ok")
      .in("company_id", companyIds),
    admin.from("listing_sources").select("listing_id").in("listing_id", listingIds),
  ]);
  if (companiesResult.error) throw new Error(`Could not load companies: ${companiesResult.error.message}`);
  if (evidenceResult.error)
    throw new Error(`Could not load hiring evidence: ${evidenceResult.error.message}`);
  if (sourcesResult.error) throw new Error(`Could not load listing sources: ${sourcesResult.error.message}`);

  const companies = new Map((companiesResult.data ?? []).map((company) => [company.id, company]));
  const evidenceByCompany = new Map<string, EvidenceRecord[]>();
  for (const record of evidenceResult.data ?? []) {
    const list = evidenceByCompany.get(record.company_id) ?? [];
    list.push(record);
    evidenceByCompany.set(record.company_id, list);
  }
  const sourceCounts = new Map<string, number>();
  for (const source of sourcesResult.data ?? [])
    sourceCounts.set(source.listing_id, (sourceCounts.get(source.listing_id) ?? 0) + 1);

  const feeds = await loadFeeds([...companies.values()]);
  const changes: VerificationChange[] = [];
  let closed = 0;

  await mapWithConcurrency(listings, 5, async (listing) => {
    const company = companies.get(listing.company_id);
    const feed = feeds.get(listing.company_id) ?? null;
    const fromOfficialFeed = listing.source_type === "company_ats";

    let inLiveFeed: boolean | null = null;
    let onOfficialSite: boolean | null = null;
    if (fromOfficialFeed) {
      inLiveFeed = feed && listing.external_id ? feed.ids.has(listing.external_id) : null;
      onOfficialSite = inLiveFeed;
    } else if (listing.source_type === "government_board") {
      onOfficialSite = true; // the government board is itself the official source
    } else if (feed) {
      onOfficialSite = feed.titles.has(listing.normalized_title);
    }

    const fetched = await safeFetch(listing.apply_url, { timeoutMs: 12_000 });
    const link = classifyLink(
      fetched.ok
        ? {
            requestedUrl: listing.apply_url,
            status: fetched.status,
            finalUrl: fetched.finalUrl,
            bodyText: fetched.text,
          }
        : {
            requestedUrl: listing.apply_url,
            status: null,
            finalUrl: null,
            bodyText: "",
            failure: fetched.failure,
          },
    );

    const deadlinePassed =
      listing.deadline !== null && new Date(`${listing.deadline}T23:59:59Z`).getTime() < now.getTime();
    const applicationStatus = deadlinePassed || inLiveFeed === false ? "closed" : link.applicationStatus;

    const flags = detectSuspiciousFlags({
      title: listing.title,
      description: listing.description,
      applyUrl: listing.apply_url,
      companyDomain: company?.website_domain ?? null,
      sourceType: listing.source_type,
      hasFullDescription: fromOfficialFeed || listing.source_type === "government_board",
      postedAt: listing.posted_at ? new Date(listing.posted_at) : null,
      repostCount: listing.repost_count,
      now,
    });

    const evidence = summarizeEvidence(evidenceByCompany.get(listing.company_id) ?? [], now);
    const sourceCount = sourceCounts.get(listing.id) ?? 1;
    const outcome = computeVerification({
      sourceType: listing.source_type,
      onOfficialSite,
      inLiveFeed,
      linkStatus: link.linkStatus,
      applicationStatus,
      postedAt: listing.posted_at ? new Date(listing.posted_at) : null,
      repostCount: listing.repost_count,
      sourceCount,
      crossSourceConsistent: sourceCount > 1 && onOfficialSite !== null ? onOfficialSite : null,
      evidence,
      flags,
      now,
    });

    const { error: checkError } = await admin.from("verification_checks").insert({
      listing_id: listing.id,
      run_id: runId,
      checked_at: now.toISOString(),
      link_status: link.linkStatus,
      http_status: fetched.ok ? fetched.status : null,
      final_url: fetched.ok ? fetched.finalUrl : null,
      on_official_site: onOfficialSite,
      in_live_feed: inLiveFeed,
      application_status: applicationStatus,
      posted_at: listing.posted_at,
      posting_age_days: outcome.postingAgeDays,
      repost_count: listing.repost_count,
      suspicious_flags: toJson(flags),
      evidence_counts: toJson(evidence),
      score: outcome.score,
      score_breakdown: toJson({ ...outcome.breakdown, linkReason: link.reason }),
      tier: outcome.tier,
    });
    if (checkError) throw new Error(`Could not store verification check: ${checkError.message}`);

    const status = deadlinePassed
      ? "expired"
      : applicationStatus === "closed"
        ? "closed"
        : link.linkStatus === "broken" && inLiveFeed !== true
          ? "unreachable"
          : "active";
    const becameInactive = status !== "active" && listing.status === "active";
    if (becameInactive) closed += 1;

    const { error: updateError } = await admin
      .from("internship_listings")
      .update({
        verification_tier: outcome.tier,
        verification_score: outcome.score,
        last_verified_at: now.toISOString(),
        status,
        closed_at: status === "active" ? null : (listing.closed_at ?? now.toISOString()),
      })
      .eq("id", listing.id);
    if (updateError) throw new Error(`Could not update listing verification: ${updateError.message}`);

    if (outcome.tier !== listing.verification_tier || becameInactive) {
      changes.push({
        listingId: listing.id,
        title: listing.title,
        companyName: listing.company_name,
        previousTier: listing.verification_tier,
        tier: outcome.tier,
        becameInactive,
      });
    }
  });

  return { changes, verified: listings.length, closed };
}

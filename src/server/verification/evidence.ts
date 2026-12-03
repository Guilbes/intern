import "server-only";
import type { EvidenceType, Insert } from "@/lib/domain/enums";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import { errorMessage, mapWithConcurrency, uniqueBy } from "@/lib/utils";
import { isAiConfigured } from "@/server/ai/client";
import { classifyEvidenceWithAi } from "@/server/ai/extractors";
import { fetchJson, safeFetch } from "@/server/http/safe-fetch";
import type { CompanyRow } from "@/server/research/companies";
import { canonicalizeUrl, domainOf, normalizeCompanyName } from "@/server/research/normalize";
import { isWebSearchConfigured, searchWeb, type WebSearchResult } from "@/server/research/sources/search";
import { assessEvidenceConfidence } from "./evidence-rules";

type EvidenceInsert = Insert<"hiring_evidence">;

export type Classified = {
  type: EvidenceType;
  explicitHireStatement: boolean;
  mentionsInternsOrEntryLevel: boolean;
  publishedDate: string | null;
  demonstrates: string;
};

const WELCOME =
  /\b(welcom(e|ed|ing|es)|joined us|have joined|are joining|kicked off|onboard(ed|ing))\b.{0,80}\b(interns?|intern class|co-?ops?|new grad(uate)?s?|cohort|early[- ]career)/i;
const WELCOME_REVERSED =
  /\b(interns?|intern class|co-?ops?|new grad(uate)?s?)\b.{0,80}\b(welcom(e|ed)|joined|started|kicked off|onboard(ed|ing)|first day)\b/i;
const PROFILE =
  /\b(i'?m (happy|excited|thrilled|pleased) to (share|announce)|started a new position|i (have )?(accepted|joined|started))\b/i;
const PROGRAM =
  /\b(internship program|early careers?|students? (and|&) (new )?grad(uate)?s|university (programs?|relations)|campus programs?|intern program)\b/i;
const CAMPUS =
  /\b(career fair|campus recruiting|university recruiting|on[- ]campus|info session|handshake)\b/i;
const HIRING =
  /\b(we('re| are) hiring|now hiring|hiring (for )?(our )?(\d{4} )?(summer |fall |spring )?interns?|applications? (are )?(now )?open)\b/i;
const INTERN_WORDS =
  /\b(interns?|internships?|co-?ops?|new grad(uate)?s?|entry[- ]level|early[- ]career|students?)\b/i;

/**
 * Keyword classification used when no AI key is configured. It is intentionally strict and its
 * results can never reach "high" confidence (see assessEvidenceConfidence).
 */
export function classifyEvidenceHeuristically(
  companyName: string,
  result: Pick<WebSearchResult, "title" | "snippet" | "url">,
): Classified | null {
  const text = `${result.title}. ${result.snippet}`;
  const company = normalizeCompanyName(companyName);
  const normalizedText = normalizeCompanyName(text);
  if (!company || !normalizedText.includes(company)) return null;
  const mentionsInterns = INTERN_WORDS.test(text);
  const host = domainOf(result.url) ?? "";

  if (
    host.endsWith("linkedin.com") &&
    /\/(in|posts)\//.test(result.url) &&
    PROFILE.test(text) &&
    mentionsInterns
  ) {
    return {
      type: "employee_profile_update",
      explicitHireStatement: true,
      mentionsInternsOrEntryLevel: true,
      publishedDate: null,
      demonstrates: `A public post states that an individual started an internship or entry-level role at ${companyName}. It does not show how they were hired.`,
    };
  }
  if (WELCOME.test(text) || WELCOME_REVERSED.test(text)) {
    return {
      type: "intern_welcome_announcement",
      explicitHireStatement: true,
      mentionsInternsOrEntryLevel: true,
      publishedDate: null,
      demonstrates: `A public page mentions ${companyName} welcoming or onboarding interns or new graduates.`,
    };
  }
  if (CAMPUS.test(text) && mentionsInterns) {
    return {
      type: "university_recruiting",
      explicitHireStatement: false,
      mentionsInternsOrEntryLevel: true,
      publishedDate: null,
      demonstrates: `A public page mentions campus or university recruiting activity by ${companyName}.`,
    };
  }
  if (PROGRAM.test(text)) {
    return {
      type: "internship_program_page",
      explicitHireStatement: false,
      mentionsInternsOrEntryLevel: true,
      publishedDate: null,
      demonstrates: `A public page describes an internship or early-career program at ${companyName}.`,
    };
  }
  if (HIRING.test(text) && mentionsInterns) {
    return {
      type: "hiring_update",
      explicitHireStatement: false,
      mentionsInternsOrEntryLevel: true,
      publishedDate: null,
      demonstrates: `A public page states that ${companyName} is hiring interns or entry-level staff.`,
    };
  }
  return null;
}

function validPastDate(value: string | null, now: Date): string | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}/.test(value)) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime()) || date.getTime() > now.getTime() + 86_400_000) return null;
  return date.toISOString().slice(0, 10);
}

function isOfficialSource(url: string, company: CompanyRow): boolean {
  const host = domainOf(url);
  if (!host) return false;
  if (
    company.website_domain &&
    (host === company.website_domain || host.endsWith(`.${company.website_domain}`))
  )
    return true;
  const careersHost = domainOf(company.careers_url);
  const careersPath = company.careers_url ? new URL(company.careers_url).pathname : "";
  return Boolean(
    careersHost &&
    host === careersHost &&
    careersPath.length > 1 &&
    new URL(url).pathname.startsWith(careersPath),
  );
}

async function searchForEvidence(company: CompanyRow, year: number): Promise<WebSearchResult[]> {
  const name = `"${company.name}"`;
  const queries = [
    `${name} welcome interns OR "intern class" OR "summer interns" ${year}`,
    `${name} internship program OR "early careers" OR "university recruiting"`,
  ];
  const responses = await Promise.all(
    queries.map((query) => searchWeb(query, { maxResults: 6, recencyDays: 540 })),
  );
  const results = responses.flatMap((response) => (response.ok ? response.results : []));
  return uniqueBy(
    results.filter((result) => canonicalizeUrl(result.url)),
    (result) => canonicalizeUrl(result.url) ?? result.url,
  ).slice(0, 10);
}

/**
 * Earliest capture of a posting in the Internet Archive. A posting that has been online far
 * longer than its stated date suggests it was refreshed or reposted.
 */
export async function findFirstArchiveCapture(
  url: string,
): Promise<{ firstSeen: string; archiveUrl: string } | null> {
  const query = new URLSearchParams({
    url,
    output: "json",
    limit: "1",
    fl: "timestamp,original",
    filter: "statuscode:200",
  });
  const response = await fetchJson(`https://web.archive.org/cdx/search/cdx?${query.toString()}`, {
    timeoutMs: 15_000,
  });
  if (!response.ok || !Array.isArray(response.data)) return null;
  const row: unknown = response.data[1];
  if (!Array.isArray(row) || typeof row[0] !== "string" || !/^\d{14}$/.test(row[0])) return null;
  const stamp = row[0];
  const firstSeen = `${stamp.slice(0, 4)}-${stamp.slice(4, 6)}-${stamp.slice(6, 8)}`;
  return { firstSeen, archiveUrl: `https://web.archive.org/web/${stamp}/${url}` };
}

export type EvidenceStats = {
  searched: number;
  stored: number;
  rejectedDeadLinks: number;
  archiveChecks: number;
};

/**
 * Look for publicly available evidence of recent intern / entry-level hiring at one company.
 * Rules that keep this honest:
 *  - a source URL always comes from an actual search result or archive record, never from a model;
 *  - each source link is fetched, and dead links are not stored;
 *  - confidence is computed by fixed rules; when nothing is found, nothing is stored.
 */
export async function collectCompanyEvidence(
  admin: AppSupabaseClient,
  company: CompanyRow,
): Promise<EvidenceStats> {
  const stats: EvidenceStats = { searched: 0, stored: 0, rejectedDeadLinks: 0, archiveChecks: 0 };
  const now = new Date();
  const rows: EvidenceInsert[] = [];

  if (isWebSearchConfigured()) {
    const results = await searchForEvidence(company, now.getUTCFullYear());
    stats.searched = results.length;

    let classified: Array<{ result: WebSearchResult; item: Classified; method: "llm" | "heuristic" }> = [];
    if (results.length > 0 && isAiConfigured()) {
      try {
        const items = await classifyEvidenceWithAi(company.name, results);
        classified = items
          .filter((item) => item.isEvidence && item.aboutThisCompany)
          .flatMap((item) => {
            const result = results[item.index];
            return result
              ? [{ result, item: { ...item, type: item.type as EvidenceType }, method: "llm" as const }]
              : [];
          });
      } catch (error) {
        console.warn(
          "AI evidence classification failed; falling back to keyword rules:",
          errorMessage(error),
        );
      }
    }
    if (classified.length === 0) {
      classified = results.flatMap((result) => {
        const item = classifyEvidenceHeuristically(company.name, result);
        return item ? [{ result, item, method: "heuristic" as const }] : [];
      });
    }

    await mapWithConcurrency(classified, 4, async ({ result, item, method }) => {
      const url = canonicalizeUrl(result.url);
      if (!url) return;
      const check = await safeFetch(url, { timeoutMs: 10_000, maxBytes: 50_000 });
      // 401/403/429 mean the site blocks bots, not that the page is gone: keep it as "not checked".
      const linkOk = check.ok
        ? check.status < 400
          ? true
          : [401, 403, 429, 999].includes(check.status)
            ? null
            : false
        : null;
      if (linkOk === false) {
        stats.rejectedDeadLinks += 1;
        return;
      }
      const publishedAt = validPastDate(result.publishedAt, now) ?? validPastDate(item.publishedDate, now);
      const official = isOfficialSource(url, company);
      rows.push({
        company_id: company.id,
        evidence_type: item.type,
        source_name: domainOf(url) ?? "web",
        source_url: url,
        title: result.title.slice(0, 300) || null,
        snippet: result.snippet.slice(0, 600) || null,
        published_at: publishedAt,
        demonstrates: item.demonstrates.slice(0, 500),
        confidence: assessEvidenceConfidence({
          type: item.type,
          isOfficialSource: official,
          publishedAt: publishedAt ? new Date(publishedAt) : null,
          explicitHireStatement: item.explicitHireStatement,
          mentionsInternsOrEntryLevel: item.mentionsInternsOrEntryLevel,
          method,
          now,
        }),
        classification_method: method,
        is_official_source: official,
        link_ok: linkOk,
        link_checked_at: now.toISOString(),
      });
    });
  }

  // Archive history for up to three of the company's active official postings.
  const { data: listings, error: listingError } = await admin
    .from("internship_listings")
    .select("id, title, official_url, posted_at")
    .eq("company_id", company.id)
    .eq("status", "active")
    .not("official_url", "is", null)
    .order("first_seen_at", { ascending: true })
    .limit(3);
  if (listingError) throw new Error(`Could not load listings for archive check: ${listingError.message}`);
  for (const listing of listings ?? []) {
    if (!listing.official_url) continue;
    stats.archiveChecks += 1;
    const capture = await findFirstArchiveCapture(listing.official_url);
    if (!capture) continue;
    const gapDays = listing.posted_at
      ? Math.floor(
          (new Date(listing.posted_at).getTime() - new Date(capture.firstSeen).getTime()) / 86_400_000,
        )
      : null;
    rows.push({
      company_id: company.id,
      listing_id: listing.id,
      evidence_type: "archived_posting_history",
      source_name: "Internet Archive",
      source_url: capture.archiveUrl,
      title: `Archived copy of "${listing.title}"`,
      published_at: capture.firstSeen,
      demonstrates:
        gapDays !== null && gapDays > 30
          ? `This posting's page was already online on ${capture.firstSeen}, ${gapDays} days before its stated posting date, which suggests it was refreshed or reposted.`
          : `This posting's page has been publicly online since at least ${capture.firstSeen}.`,
      confidence: "medium",
      classification_method: "system",
      is_official_source: false,
      link_ok: true,
      link_checked_at: now.toISOString(),
    });
    if (!listing.posted_at) {
      await admin
        .from("internship_listings")
        .update({ posted_at: `${capture.firstSeen}T00:00:00Z`, posted_at_source: "archive" })
        .eq("id", listing.id);
    }
  }

  if (rows.length > 0) {
    const { error } = await admin.from("hiring_evidence").upsert(
      uniqueBy(rows, (row) => row.source_url),
      { onConflict: "company_id,source_url" },
    );
    if (error) throw new Error(`Could not store hiring evidence: ${error.message}`);
    stats.stored = rows.length;
  }
  const { error: stampError } = await admin
    .from("companies")
    .update({ last_evidence_check_at: now.toISOString() })
    .eq("id", company.id);
  if (stampError) throw new Error(`Could not update company: ${stampError.message}`);
  return stats;
}

/** Record that the official board currently lists internship roles: evidence of recruiting activity, not of a hire. */
export async function recordActivePostingsEvidence(
  admin: AppSupabaseClient,
  company: CompanyRow,
  boardUrl: string,
  internshipCount: number,
): Promise<void> {
  if (internshipCount <= 0) return;
  const today = new Date().toISOString().slice(0, 10);
  const { error } = await admin.from("hiring_evidence").upsert(
    {
      company_id: company.id,
      evidence_type: "active_official_postings",
      source_name: "Official careers board",
      source_url: boardUrl,
      title: `${company.name} careers board`,
      published_at: today,
      collected_at: new Date().toISOString(),
      demonstrates: `${company.name}'s official careers board listed ${internshipCount} in-scope internship posting${internshipCount === 1 ? "" : "s"} on ${today}. This shows the company is advertising roles, not that anyone has been hired.`,
      confidence: "medium",
      classification_method: "system",
      is_official_source: true,
      link_ok: true,
      link_checked_at: new Date().toISOString(),
    },
    { onConflict: "company_id,source_url" },
  );
  if (error) throw new Error(`Could not record board evidence: ${error.message}`);
}

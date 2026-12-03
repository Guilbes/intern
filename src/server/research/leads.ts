import type { InternshipCategory, SourceType } from "@/lib/domain/enums";
import { CATEGORY_LABELS } from "@/lib/domain/enums";
import { canonicalizeUrl, domainOf, isInternshipTitle, parseAtsUrl, type AtsReference } from "./normalize";
import type { WebSearchResult } from "./sources/search";

/** Search phrases per category. Kept short: search engines do the fuzzy matching. */
const CATEGORY_QUERIES: Record<InternshipCategory, string[]> = {
  help_desk: ["help desk intern", "service desk internship"],
  it_support: ["IT support intern", "desktop support internship"],
  technical_support: ["technical support intern", "support engineer internship"],
  cybersecurity: ["cybersecurity intern", "information security internship"],
  information_technology: ["information technology intern", "IT internship"],
  computer_science: ["software engineer intern", "computer science internship"],
  it_risk_management: ["IT risk intern", "technology risk internship"],
  grc: ["GRC intern", "governance risk compliance internship"],
  security_analyst: ["security analyst intern", "SOC analyst internship"],
  systems_administration: ["systems administrator intern", "IT infrastructure internship"],
  network_administration: ["network engineer intern", "network administration internship"],
};

export const OFFICIAL_ATS_DOMAINS = [
  "boards.greenhouse.io",
  "job-boards.greenhouse.io",
  "jobs.lever.co",
  "jobs.ashbyhq.com",
];
export const JOB_BOARD_DOMAINS = ["linkedin.com", "indeed.com", "wellfound.com"];

export type SearchPlan = {
  query: string;
  includeDomains?: string[];
  purpose: "official" | "job_board" | "institutional";
};

/** The searches run for one category: official careers systems first, then job boards, then .edu/.gov boards. */
export function buildSearchPlan(category: InternshipCategory, year: number): SearchPlan[] {
  const phrases = CATEGORY_QUERIES[category];
  const plans: SearchPlan[] = [];
  for (const phrase of phrases) {
    plans.push({ query: `"${phrase}" ${year}`, includeDomains: OFFICIAL_ATS_DOMAINS, purpose: "official" });
  }
  plans.push({
    query: `${phrases[0]} ${year} apply`,
    includeDomains: JOB_BOARD_DOMAINS,
    purpose: "job_board",
  });
  plans.push({
    query: `${CATEGORY_LABELS[category]} internship ${year} student careers apply site:.edu OR site:.gov`,
    purpose: "institutional",
  });
  return plans;
}

export type Lead =
  | { kind: "ats"; ats: AtsReference; url: string; titleHint: string }
  | {
      kind: "posting";
      sourceName: string;
      sourceType: SourceType;
      url: string;
      title: string;
      companyName: string;
      location: string | null;
      snippet: string;
      publishedAt: string | null;
    };

type TitleParts = { title: string; companyName: string; location: string | null };

const ARTICLE_TITLE =
  /^(how|why|what|when|where|which|should|top|best|the (best|top|ultimate|complete)|\d+\s|a guide|guide)\b|\?|\b(guide|tips|advice|explained|salary|salaries|interview questions|resume (examples?|templates?)|cover letters?|blog|review|reviews|vs\.?)\b/i;

function clean(value: string): string {
  return value
    .replace(/\s+/g, " ")
    .replace(/^[\s|·\-–—:]+|[\s|·\-–—:]+$/g, "")
    .trim();
}

/**
 * Pull role, company and location out of a job-board result title. Each board has a stable
 * title format; anything that does not fit is skipped rather than guessed.
 */
export function parseJobBoardTitle(host: string, rawTitle: string): TitleParts | null {
  const title = rawTitle.replace(/\s+/g, " ").trim();
  if (host.endsWith("linkedin.com")) {
    // "Acme hiring IT Support Intern in Austin, TX | LinkedIn"
    const hiring = title.match(/^(.+?) hiring (.+?)(?: in (.+?))?\s*\|\s*LinkedIn$/i);
    if (hiring?.[1] && hiring[2]) {
      return {
        companyName: clean(hiring[1]),
        title: clean(hiring[2]),
        location: hiring[3] ? clean(hiring[3]) : null,
      };
    }
    return null;
  }
  if (host.endsWith("indeed.com")) {
    // "IT Support Intern - Acme - Austin, TX | Indeed.com"
    const parts = title.replace(/\s*\|\s*Indeed(\.com)?$/i, "").split(/\s+-\s+/);
    if (parts.length >= 2 && parts[0] && parts[1]) {
      const last = parts.length >= 3 ? parts[parts.length - 1] : undefined;
      return { title: clean(parts[0]), companyName: clean(parts[1]), location: last ? clean(last) : null };
    }
    return null;
  }
  if (host.endsWith("wellfound.com")) {
    // "IT Intern at Acme • Remote | Wellfound"
    const match = title.match(/^(.+?) at (.+?)(?:\s*[•·]\s*(.+?))?\s*(?:\|\s*Wellfound)?$/i);
    if (match?.[1] && match[2]) {
      return {
        title: clean(match[1]),
        companyName: clean(match[2]),
        location: match[3] ? clean(match[3]) : null,
      };
    }
    return null;
  }
  // Articles and advice pages mention internships in their titles but are not postings.
  if (ARTICLE_TITLE.test(title)) return null;
  // Generic "Role - Company" / "Role | Company" / "Role at Company".
  const at = title.match(/^(.+?) at (.+?)$/i);
  if (at?.[1] && at[2] && isInternshipTitle(at[1]))
    return { title: clean(at[1]), companyName: clean(at[2]), location: null };
  const parts = title.split(/\s+[|\-–—]\s+/);
  if (parts.length >= 2 && parts[0] && parts[1] && isInternshipTitle(parts[0])) {
    return {
      title: clean(parts[0]),
      companyName: clean(parts[parts.length - 1] ?? parts[1]),
      location: null,
    };
  }
  return null;
}

function sourceFor(host: string): { name: string; type: SourceType } {
  if (host.endsWith("linkedin.com")) return { name: "linkedin", type: "job_board" };
  if (host.endsWith("indeed.com")) return { name: "indeed", type: "job_board" };
  if (host.endsWith("wellfound.com")) return { name: "wellfound", type: "job_board" };
  if (host.endsWith(".gov")) return { name: host, type: "government_board" };
  if (host.endsWith(".edu")) return { name: host, type: "university_board" };
  return { name: host, type: "search_result" };
}

const LISTING_INDEX_PATH = /\/(jobs?\/?(search)?|careers?\/?|internships?\/?|q-[^/]+-jobs\.html)$/i;

/**
 * Turn raw search results into leads. Links to official careers systems become "ats" leads and
 * are then read from the employer's own feed; everything else must look like a single posting.
 */
export function resultsToLeads(results: readonly WebSearchResult[]): Lead[] {
  const leads: Lead[] = [];
  const seen = new Set<string>();
  for (const result of results) {
    const url = canonicalizeUrl(result.url);
    const host = domainOf(result.url);
    if (!url || !host || seen.has(url)) continue;
    seen.add(url);

    const ats = parseAtsUrl(url);
    if (ats) {
      leads.push({ kind: "ats", ats, url, titleHint: result.title });
      continue;
    }
    // Search and category pages list many jobs; they are not a posting.
    if (LISTING_INDEX_PATH.test(new URL(url).pathname) || /[?&](q|keywords?|search)=/i.test(url)) continue;

    const parts = parseJobBoardTitle(host, result.title);
    if (
      !parts ||
      !isInternshipTitle(parts.title) ||
      parts.companyName.length < 2 ||
      parts.companyName.length > 80
    )
      continue;
    const source = sourceFor(host);
    leads.push({
      kind: "posting",
      sourceName: source.name,
      sourceType: source.type,
      url,
      title: parts.title,
      companyName: parts.companyName,
      location: parts.location,
      snippet: result.snippet,
      publishedAt: result.publishedAt,
    });
  }
  return leads;
}

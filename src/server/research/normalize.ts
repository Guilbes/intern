import type { AtsProvider, InternshipCategory, WorkArrangement } from "@/lib/domain/enums";

const COMPANY_SUFFIXES =
  /\b(incorporated|inc|llc|l\.l\.c|ltd|limited|corp|corporation|co|company|plc|gmbh|holdings|group|technologies|technology)\b\.?/g;

export function normalizeCompanyName(name: string): string {
  return name
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/^the\s+/, "")
    .replace(COMPANY_SUFFIXES, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

/**
 * Canonical form of a job title for duplicate and repost detection:
 * seasons, years, requisition numbers and "internship" spelling variants are removed.
 */
export function normalizeTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/\b(19|20)\d{2}\b/g, " ")
    .replace(/\b(spring|summer|fall|autumn|winter)\b/g, " ")
    .replace(/\b(req|requisition|job)\s*(id|#|no\.?)?\s*[:#-]?\s*[a-z]*\d{3,}\b/g, " ")
    .replace(/\binternships?\b/g, "intern")
    .replace(/\bco[- ]?ops?\b/g, "coop")
    .replace(/[^a-z0-9+#]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

export function normalizeLocation(location: string | null | undefined): string {
  return (location ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

const INTERNSHIP_TITLE =
  /\b(intern|interns|internship|internships|co-?op|apprentice|apprenticeship|trainee|student (worker|assistant|technician|employee|trainee)|summer (analyst|associate|student)|pathways)\b/i;

export function isInternshipTitle(title: string): boolean {
  return INTERNSHIP_TITLE.test(title);
}

// Ordered from most to least specific: the first rule that matches wins.
const CATEGORY_RULES: ReadonlyArray<[InternshipCategory, RegExp]> = [
  [
    "grc",
    /\b(grc|governance,? risk|risk (and|&) compliance|compliance (analyst|intern|specialist|associate)|security compliance|it compliance|privacy (analyst|intern))\b/i,
  ],
  [
    "it_risk_management",
    /\b((it|technology|cyber|cybersecurity|information security|tech|operational) risk|risk (management|analyst|assurance|advisory)|it audit|technology audit|internal audit)\b/i,
  ],
  [
    "security_analyst",
    /\b(security (operations|analyst)|soc (analyst|intern)|threat (intelligence|detection|hunting)|incident response|detection (and|&) response)\b/i,
  ],
  [
    "cybersecurity",
    /\b(cyber ?security|information security|infosec|security (engineer|engineering|intern|research|architecture)|appsec|application security|product security|penetration|offensive security|cloud security|iam\b|identity (and|&) access)/i,
  ],
  ["help_desk", /\b(help ?desk|service ?desk)\b/i],
  [
    "technical_support",
    /\b(technical support|tech support|support engineer|customer support engineer|product support|support specialist|technical solutions)\b/i,
  ],
  [
    "it_support",
    /\b(it support|desktop support|it technician|it intern|end[- ]user (computing|support|services)|it operations|it specialist|it helpdesk|workplace technology|it services|it service)\b/i,
  ],
  [
    "network_administration",
    /\b(network (admin|administrator|administration|engineer|engineering|operations|technician|intern)|noc\b|networking intern)/i,
  ],
  [
    "systems_administration",
    /\b(systems? admin|sysadmin|systems? (engineer|engineering) intern|infrastructure|devops|site reliability|sre\b|cloud (engineer|operations|infrastructure)|platform engineer|it infrastructure)/i,
  ],
  [
    "information_technology",
    /\b(information technology|information systems|\bit\b|business systems|enterprise (systems|applications)|corporate (engineering|it)|technology (intern|analyst))/i,
  ],
  [
    "computer_science",
    /\b(software|developer|engineering intern|engineer intern|computer science|data (engineer|engineering|science|scientist|analyst)|machine learning|full[- ]?stack|back[- ]?end|front[- ]?end|\bqa\b|quality assurance|sdet|firmware|embedded|web development|mobile (developer|engineer)|research (scientist|engineer))/i,
  ],
];

/** Assign one of the supported categories, or null when the role is outside the scope of the app. */
export function classifyCategory(title: string, description = ""): InternshipCategory | null {
  for (const [category, pattern] of CATEGORY_RULES) {
    if (pattern.test(title)) return category;
  }
  // Fall back to the opening of the description for ambiguous titles such as "Summer Intern".
  const opening = description.slice(0, 600);
  for (const [category, pattern] of CATEGORY_RULES) {
    if (pattern.test(opening)) return category;
  }
  return null;
}

export function detectArrangement(location: string | null | undefined, description = ""): WorkArrangement {
  const text = `${location ?? ""} ${description.slice(0, 1500)}`.toLowerCase();
  if (/\bhybrid\b/.test(text)) return "hybrid";
  if (
    /\b(fully remote|100% remote|remote[- ]first|work from home|remote)\b/.test(location?.toLowerCase() ?? "")
  )
    return "remote";
  if (
    /\b(fully remote|100% remote|remote position|remote role|remote internship|work from home|this (role|position) is remote)\b/.test(
      text,
    )
  )
    return "remote";
  if (/\b(on[- ]?site|in[- ]office|in[- ]person)\b/.test(text)) return "onsite";
  return location && location.trim() ? "onsite" : "unknown";
}

export type AtsReference = { provider: AtsProvider; boardToken: string; jobId: string | null };

/** Recognise links to hosted applicant-tracking systems and pull out the board token and job id. */
export function parseAtsUrl(rawUrl: string): AtsReference | null {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  const segments = url.pathname.split("/").filter(Boolean);

  if (
    host === "boards.greenhouse.io" ||
    host === "job-boards.greenhouse.io" ||
    host === "boards.eu.greenhouse.io"
  ) {
    if (segments[0] === "embed") {
      const token = url.searchParams.get("for");
      return token
        ? { provider: "greenhouse", boardToken: token.toLowerCase(), jobId: url.searchParams.get("token") }
        : null;
    }
    const token = segments[0];
    if (!token) return null;
    const jobId = segments[1] === "jobs" && segments[2] ? (segments[2].match(/^\d+/)?.[0] ?? null) : null;
    return { provider: "greenhouse", boardToken: token.toLowerCase(), jobId };
  }
  if (host === "jobs.lever.co" || host === "jobs.eu.lever.co") {
    const token = segments[0];
    if (!token) return null;
    return { provider: "lever", boardToken: token.toLowerCase(), jobId: segments[1] ?? null };
  }
  if (host === "jobs.ashbyhq.com") {
    const token = segments[0];
    if (!token) return null;
    return {
      provider: "ashby",
      boardToken: decodeURIComponent(token).toLowerCase(),
      jobId: segments[1] ?? null,
    };
  }
  return null;
}

const TRACKING_PARAMS =
  /^(utm_.*|gh_src|gh_jid|source|src|ref|refid|referrer|trk|trackingid|lever-source.*|ashby_jid|fbclid|gclid|mc_.*)$/i;

/** Stable form of a URL for comparing sightings of the same page. */
export function canonicalizeUrl(rawUrl: string): string | null {
  try {
    const url = new URL(rawUrl);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    url.hash = "";
    url.hostname = url.hostname.toLowerCase().replace(/^www\./, "");
    for (const key of [...url.searchParams.keys()]) {
      if (TRACKING_PARAMS.test(key)) url.searchParams.delete(key);
    }
    url.searchParams.sort();
    url.pathname = url.pathname.replace(/\/+$/, "") || "/";
    return url.toString();
  } catch {
    return null;
  }
}

export function domainOf(rawUrl: string | null | undefined): string | null {
  if (!rawUrl) return null;
  try {
    return new URL(rawUrl).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

/**
 * The unique identity of a listing. Official feed entries are keyed by their ATS id, so the
 * same job found again (in the feed or through a job-board link to it) can never be stored twice.
 * Everything else is keyed by company + role + location.
 */
export function buildDedupeKey(input: {
  ats?: { provider: AtsProvider; boardToken: string; jobId: string } | null;
  externalSource?: { name: string; id: string } | null;
  companyName: string;
  title: string;
  location: string | null;
}): string {
  if (input.ats) return `ats:${input.ats.provider}:${input.ats.boardToken}:${input.ats.jobId}`;
  if (input.externalSource) return `src:${input.externalSource.name}:${input.externalSource.id}`;
  return `role:${normalizeCompanyName(input.companyName)}|${normalizeTitle(input.title)}|${normalizeLocation(input.location)}`;
}

const HTML_ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&apos;": "'",
  "&nbsp;": " ",
};

function decodeEntities(text: string): string {
  return text
    .replace(/&(amp|lt|gt|quot|#39|apos|nbsp);/g, (entity) => HTML_ENTITIES[entity] ?? entity)
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code: string) => String.fromCodePoint(parseInt(code, 16)));
}

/** Convert job-description HTML to readable plain text, keeping list and paragraph breaks. */
export function htmlToText(html: string): string {
  let text = html;
  // Some feeds (Greenhouse) deliver HTML that is itself entity-encoded.
  if (/&lt;\/?[a-z]/i.test(text)) text = decodeEntities(text);
  return decodeEntities(
    text
      .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<li[^>]*>/gi, "\n- ")
      .replace(/<\/(p|div|h[1-6]|li|ul|ol|tr|section)>/gi, "\n")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/[ \t ]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

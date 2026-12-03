import type { InternshipCategory } from "@/lib/domain/enums";
import { EMPTY_REQUIREMENTS, type EducationLevel, type ListingRequirements } from "@/lib/domain/schemas";
import { findSkillsInText } from "@/lib/skills/match";
import { SKILLS_BY_SLUG } from "@/lib/skills/taxonomy";

type Section = "required" | "preferred" | "neutral";

const PREFERRED_HEADING =
  /^\W*(preferred|nice[- ]to[- ]have|bonus|desired|plus(es)?|pluses|ideal(ly)?|what would be great|extra credit|additional (qualifications|skills)|it'?s a plus|good to have)\b/i;
const REQUIRED_HEADING =
  /^\W*(requirements?|required|minimum|basic|qualifications?|what you('ll)? (need|bring)|who you are|you (have|are|should have)|must[- ]haves?|skills?( and| &)? (experience|qualifications)|about you|what we('re| are) looking for|eligibility)\b/i;
const NEUTRAL_HEADING =
  /^\W*(responsibilities|what you('ll| will) do|about (the|this) (role|team|job|position|internship)|about us|the role|duties|benefits|perks|compensation|why join|who we are|equal opportunity)\b/i;
const PREFERRED_INLINE =
  /\b(preferred|a plus|is a plus|nice to have|bonus|desired|ideally|helpful but not required|not required)\b/i;

function isHeading(line: string): boolean {
  const trimmed = line.trim();
  return trimmed.length > 0 && trimmed.length <= 80 && !trimmed.startsWith("-") && !/[.;]$/.test(trimmed);
}

/** Split a description into text that states requirements and text that states preferences. */
export function splitRequirementSections(description: string): {
  required: string;
  preferred: string;
  neutral: string;
} {
  const buckets: Record<Section, string[]> = { required: [], preferred: [], neutral: [] };
  let current: Section = "neutral";
  let sawHeading = false;

  for (const line of description.split("\n")) {
    if (isHeading(line)) {
      if (PREFERRED_HEADING.test(line)) {
        current = "preferred";
        sawHeading = true;
        continue;
      }
      if (REQUIRED_HEADING.test(line)) {
        current = "required";
        sawHeading = true;
        continue;
      }
      if (NEUTRAL_HEADING.test(line)) {
        current = "neutral";
        sawHeading = true;
        continue;
      }
    }
    const target: Section = current !== "preferred" && PREFERRED_INLINE.test(line) ? "preferred" : current;
    buckets[target].push(line);
  }

  // With no recognisable headings the whole text is treated as requirements, minus "preferred" sentences.
  if (!sawHeading) {
    return { required: buckets.neutral.join("\n"), preferred: buckets.preferred.join("\n"), neutral: "" };
  }
  return {
    required: buckets.required.join("\n"),
    preferred: buckets.preferred.join("\n"),
    neutral: buckets.neutral.join("\n"),
  };
}

const CERTIFICATION_SLUGS = ["comptia-a-plus", "comptia-network-plus", "comptia-security-plus", "ccna"];
const EXTRA_CERTIFICATIONS: ReadonlyArray<[string, RegExp]> = [
  ["CISSP", /\bcissp\b/i],
  ["CISA", /\bcisa\b(?! (cybersecurity|\.gov))/i],
  ["CEH", /\b(ceh|certified ethical hacker)\b/i],
  ["AWS Certified Cloud Practitioner", /\b(aws (certified )?cloud practitioner)\b/i],
  ["Microsoft Azure Fundamentals (AZ-900)", /\b(az-?900|azure fundamentals)\b/i],
  ["ITIL Foundation", /\bitil (v?\d )?foundation\b/i],
  ["Google IT Support Certificate", /\bgoogle it support\b/i],
];

function findCertifications(text: string): string[] {
  const found = findSkillsInText(text)
    .filter((slug) => CERTIFICATION_SLUGS.includes(slug))
    .map((slug) => SKILLS_BY_SLUG.get(slug)?.name ?? slug);
  for (const [name, pattern] of EXTRA_CERTIFICATIONS) {
    if (pattern.test(text)) found.push(name);
  }
  return found;
}

const EDUCATION_PATTERNS: ReadonlyArray<[EducationLevel, RegExp]> = [
  ["doctorate", /\b(ph\.?d|doctoral|doctorate)\b/i],
  ["master", /\b(master'?s|m\.?s\.? (degree|student|program)|mba|graduate (student|degree|program))\b/i],
  [
    "bachelor",
    /\b(bachelor'?s|b\.?s\.?\b|b\.?a\.?\b|undergraduate|four[- ]year (degree|college|university)|college (student|junior|senior|sophomore)|rising (junior|senior|sophomore)|university student)/i,
  ],
  [
    "associate",
    /\b(associate'?s? degree|community college|two[- ]year (degree|college)|technical (school|college))\b/i,
  ],
  ["high_school", /\b(high school (diploma|student|graduate)|ged)\b/i],
];

const FIELD_PATTERNS: ReadonlyArray<[string, RegExp]> = [
  ["Computer Science", /\bcomputer science\b/i],
  ["Information Technology", /\binformation technology\b/i],
  ["Information Systems", /\b(management information systems|information systems|\bmis\b)/i],
  ["Cybersecurity", /\b(cyber ?security|information security|information assurance)\b/i],
  ["Computer Engineering", /\bcomputer engineering\b/i],
  ["Software Engineering", /\bsoftware engineering\b/i],
  ["Data Science", /\bdata science\b/i],
  ["Business", /\b(business administration|accounting|finance)\b/i],
  ["Related field", /\brelated (technical )?(field|discipline|major|degree)\b/i],
];

const COURSEWORK_SENTENCE = /\b(coursework|courses|classes|completed .{0,30}course)\b[^.\n]{0,200}/gi;

function findExperienceYears(text: string): number | null {
  const match = text.match(
    /(\d{1,2})\s*\+?\s*(?:-\s*\d{1,2}\s*)?(?:years?|yrs?)\b[^.\n]{0,40}\b(experience|exp)\b/i,
  );
  if (!match?.[1]) return null;
  const years = Number(match[1]);
  return Number.isFinite(years) && years <= 20 ? years : null;
}

function triState(text: string, positive: RegExp, negative?: RegExp): boolean | null {
  if (negative?.test(text)) return false;
  if (positive.test(text)) return true;
  return null;
}

/**
 * Keyword-based requirement extraction. It is used when no AI key is configured and as the
 * safety net when the AI call fails; results are labelled "heuristic" wherever they are shown.
 */
export function extractRequirementsHeuristically(description: string): ListingRequirements {
  if (!description.trim()) return EMPTY_REQUIREMENTS;
  const sections = splitRequirementSections(description);
  const requiredText = sections.required || sections.neutral;
  const requiredSkills = findSkillsInText(requiredText);
  const preferredSkills = findSkillsInText(sections.preferred).filter(
    (slug) => !requiredSkills.includes(slug),
  );

  const requiredCerts = findCertifications(sections.required);
  const preferredCerts = findCertifications(
    `${sections.preferred}\n${sections.required ? "" : sections.neutral}`,
  ).filter((name) => !requiredCerts.includes(name));
  const certificationSlugs = new Set(CERTIFICATION_SLUGS);

  const educationLevel =
    [...EDUCATION_PATTERNS].reverse().find(([, pattern]) => pattern.test(description))?.[0] ?? null;
  const educationFields = FIELD_PATTERNS.filter(([, pattern]) => pattern.test(description)).map(
    ([name]) => name,
  );

  const coursework = new Set<string>();
  for (const sentence of description.match(COURSEWORK_SENTENCE) ?? []) {
    for (const slug of findSkillsInText(sentence)) coursework.add(SKILLS_BY_SLUG.get(slug)?.name ?? slug);
  }

  return {
    requiredSkills: requiredSkills.filter((slug) => !certificationSlugs.has(slug)),
    preferredSkills: preferredSkills.filter((slug) => !certificationSlugs.has(slug)),
    educationLevel,
    educationFields,
    enrollmentRequired: triState(
      description,
      /\b(currently enrolled|must be enrolled|actively enrolled|enrolled in (an? )?(accredited|undergraduate|graduate|bachelor|degree)|currently pursuing|pursuing (a|an) (bachelor|master|associate|degree|undergraduate|graduate)|returning to school|current (student|undergraduate))\b/i,
    ),
    minExperienceYears: findExperienceYears(requiredText),
    requiredCertifications: requiredCerts,
    preferredCertifications: preferredCerts,
    coursework: [...coursework],
    citizenshipRequired: triState(
      description,
      /\b(u\.?s\.? citizen(ship)? (is )?(required|only)|must be a u\.?s\.? citizen|u\.?s\.? citizens only)\b/i,
    ),
    sponsorshipAvailable: triState(
      description,
      /\b(visa sponsorship (is )?available|will sponsor|sponsorship (is )?(available|provided|offered))\b/i,
      /\b(not (able|eligible) to (sponsor|provide sponsorship)|no (visa )?sponsorship|without (the need for |requiring )?(visa )?sponsorship|not (offer|provide|sponsor)\w* (visa|work|employment)|unable to sponsor|does not (offer|provide) (visa )?sponsorship|will not sponsor|cannot sponsor|not sponsor)\b/i,
    ),
    clearanceRequired: triState(
      description,
      /\b(security clearance|secret clearance|top secret|ts\/sci|public trust)\b/i,
    ),
  };
}

/**
 * Skills that are typical for a category. They are only used, and labelled as such, when a
 * listing states no skills at all, so that a bare posting does not look like a perfect match.
 */
export const CATEGORY_BASELINE_SKILLS: Record<InternshipCategory, string[]> = {
  help_desk: ["troubleshooting", "customer-service", "windows", "ticketing-systems", "communication"],
  it_support: ["troubleshooting", "windows", "hardware-support", "active-directory", "customer-service"],
  technical_support: [
    "troubleshooting",
    "customer-service",
    "communication",
    "ticketing-systems",
    "problem-solving",
  ],
  cybersecurity: ["security-fundamentals", "tcp-ip", "linux", "python", "siem"],
  information_technology: ["troubleshooting", "windows", "tcp-ip", "microsoft-365", "communication"],
  computer_science: ["python", "git", "data-structures", "sql", "problem-solving"],
  it_risk_management: ["risk-assessment", "nist-frameworks", "compliance-auditing", "excel", "communication"],
  grc: ["compliance-auditing", "risk-assessment", "nist-frameworks", "security-policies", "communication"],
  security_analyst: ["siem", "incident-response", "security-fundamentals", "tcp-ip", "linux"],
  systems_administration: [
    "linux",
    "windows-server",
    "scripting-automation",
    "virtualization",
    "active-directory",
  ],
  network_administration: ["tcp-ip", "routing-switching", "dns-dhcp", "firewalls", "troubleshooting"],
};

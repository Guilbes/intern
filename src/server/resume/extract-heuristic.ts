import { EMPTY_RESUME_PROFILE, type ResumeProfile } from "@/lib/domain/schemas";
import { findSkillsInText, resolveSkill } from "@/lib/skills/match";
import { SKILLS_BY_SLUG } from "@/lib/skills/taxonomy";

type SectionName =
  "education" | "experience" | "projects" | "skills" | "certifications" | "coursework" | "summary" | "other";

const SECTION_HEADINGS: ReadonlyArray<[SectionName, RegExp]> = [
  ["education", /^(education|academic background|academics)$/i],
  [
    "experience",
    /^((work|professional|relevant|related)? ?experience|employment( history)?|work history|internships?)$/i,
  ],
  ["projects", /^((academic|personal|technical|selected|relevant)? ?projects)$/i],
  [
    "skills",
    /^((technical|core|key|relevant)? ?skills|technical proficiencies|technologies|skills (&|and) (tools|technologies))$/i,
  ],
  ["certifications", /^(certifications?|licenses? (&|and) certifications?|certificates?)$/i],
  ["coursework", /^(relevant coursework|coursework|courses)$/i],
  ["summary", /^(summary|objective|profile|professional summary|about me)$/i],
  [
    "other",
    /^(activities|leadership|awards|honors|volunteer( experience)?|interests|references|publications|languages)$/i,
  ],
];

const LANGUAGE_SLUGS = new Set([
  "python",
  "powershell",
  "bash",
  "sql",
  "javascript",
  "java",
  "c-cpp",
  "csharp",
  "html-css",
]);
const TOOL_SLUGS = new Set([
  "ticketing-systems",
  "siem",
  "wireshark",
  "git",
  "remote-support",
  "mobile-device-management",
  "vulnerability-management",
  "endpoint-security",
  "network-monitoring",
  "grc-tools",
  "excel",
  "containers",
  "infrastructure-as-code",
  "microsoft-365",
  "google-workspace",
]);
const CERT_SLUGS = new Set(["comptia-a-plus", "comptia-network-plus", "comptia-security-plus", "ccna"]);
const DATE =
  "(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?\\s+)?(?:19|20)\\d{2}|\\d{1,2}/(?:19|20)\\d{2}";
const DATE_RANGE = new RegExp(`(${DATE})\\s*(?:-|–|—|to)\\s*(${DATE}|present|current|now)`, "i");
const SINGLE_DATE = new RegExp(`(${DATE})`, "i");
const BULLET = /^\s*(?:[-•·▪◦*●‣○]|\d+[.)])\s+/;

function splitSections(text: string): Record<SectionName | "header", string[]> {
  const sections: Record<SectionName | "header", string[]> = {
    header: [],
    education: [],
    experience: [],
    projects: [],
    skills: [],
    certifications: [],
    coursework: [],
    summary: [],
    other: [],
  };
  let current: SectionName | "header" = "header";
  for (const rawLine of text.split("\n")) {
    const line = rawLine.trim();
    if (!line) continue;
    const bare = line.replace(/[:\s]+$/, "");
    const heading =
      bare.length <= 40 ? SECTION_HEADINGS.find(([, pattern]) => pattern.test(bare)) : undefined;
    if (heading) {
      current = heading[0];
      continue;
    }
    sections[current].push(line);
  }
  return sections;
}

function parseEducation(lines: string[]): ResumeProfile["education"] {
  const entries: ResumeProfile["education"] = [];
  for (const line of lines) {
    const isInstitution = /\b(university|college|institute|school|academy|polytechnic)\b/i.test(line);
    const degree = line.match(
      /\b(bachelor[^,;|]*|master[^,;|]*|associate[^,;|]*|b\.?s\.?c?\.?|b\.?a\.?|m\.?s\.?|a\.?a\.?s?\.?|ph\.?d\.?)(?:\s+(?:in|of)\s+([^,;|(]+))?/i,
    );
    const date = line.match(DATE_RANGE)?.[2] ?? line.match(SINGLE_DATE)?.[1] ?? null;
    const gpa = line.match(/\bgpa[:\s]*([0-4]\.\d{1,2})/i)?.[1] ?? null;
    if (isInstitution && !BULLET.test(line)) {
      entries.push({
        institution: line
          .replace(DATE_RANGE, "")
          .replace(SINGLE_DATE, "")
          .replace(/[|,–—-]\s*$/, "")
          .trim()
          .slice(0, 300),
        degree: degree?.[0]?.trim() ?? null,
        field: degree?.[2]?.trim() ?? null,
        graduationDate: date,
        gpa,
      });
      continue;
    }
    const last = entries[entries.length - 1];
    if (!last) continue;
    if (degree && !last.degree) {
      last.degree = degree[0].trim().slice(0, 300);
      last.field = degree[2]?.trim().slice(0, 300) ?? last.field;
    }
    if (date && !last.graduationDate) last.graduationDate = date;
    if (gpa && !last.gpa) last.gpa = gpa;
  }
  return entries.slice(0, 10);
}

function parseExperience(lines: string[]): ResumeProfile["experience"] {
  const entries: ResumeProfile["experience"] = [];
  let pendingHeader: string | null = null;
  for (const line of lines) {
    if (BULLET.test(line)) {
      entries[entries.length - 1]?.highlights.push(line.replace(BULLET, "").slice(0, 600));
      continue;
    }
    const range = line.match(DATE_RANGE);
    if (range) {
      const withoutDates = line
        .replace(DATE_RANGE, "")
        .replace(/[|,–—-]\s*$/, "")
        .trim();
      const header = withoutDates || pendingHeader || "Experience";
      const [title, organization] = header.split(/\s+(?:\||@|at|–|—|-)\s+|,\s+/, 2);
      entries.push({
        title: (title ?? header).slice(0, 300),
        organization:
          organization?.slice(0, 300) ?? (withoutDates && pendingHeader ? pendingHeader.slice(0, 300) : null),
        startDate: range[1] ?? null,
        endDate: range[2] ?? null,
        highlights: [],
      });
      pendingHeader = null;
    } else {
      pendingHeader = line;
    }
  }
  return entries.slice(0, 30);
}

const TECH_LINE = /^(technologies|tech stack|tech|tools|stack|built with)\s*:\s*/i;

/** A project heading is a short line that is not a sentence; anything else describes the project above it. */
function looksLikeProjectTitle(line: string): boolean {
  return line.split(/\s+/).length <= 9 && !/[.;]$/.test(line) && !TECH_LINE.test(line);
}

function parseProjects(lines: string[]): ResumeProfile["projects"] {
  const projects: ResumeProfile["projects"] = [];
  const explicitTech = new Map<ResumeProfile["projects"][number], string[]>();
  for (const line of lines) {
    const last = projects[projects.length - 1];
    if (last && TECH_LINE.test(line)) {
      explicitTech.set(
        last,
        line
          .replace(TECH_LINE, "")
          .split(/[,;|]/)
          .map((item) => item.trim())
          .filter(Boolean)
          .slice(0, 20),
      );
      continue;
    }
    if (last && (BULLET.test(line) || !looksLikeProjectTitle(line))) {
      last.description = `${last.description ? `${last.description} ` : ""}${line.replace(BULLET, "")}`.slice(
        0,
        1500,
      );
      continue;
    }
    const name = line
      .replace(BULLET, "")
      .replace(DATE_RANGE, "")
      .replace(SINGLE_DATE, "")
      .split(/\s+[|–—]\s+/)[0]
      ?.trim();
    if (name) projects.push({ name: name.slice(0, 300), description: null, technologies: [] });
  }
  for (const project of projects) {
    project.technologies =
      explicitTech.get(project) ??
      findSkillsInText(`${project.name} ${project.description ?? ""}`).map(
        (slug) => SKILLS_BY_SLUG.get(slug)?.name ?? slug,
      );
  }
  return projects.slice(0, 30);
}

/**
 * Keyword and layout based resume extraction. It is the fallback when no AI key is configured
 * and only reports what it literally finds; users can correct everything afterwards.
 */
export function extractResumeHeuristically(text: string): ResumeProfile {
  if (!text.trim()) return EMPTY_RESUME_PROFILE;
  const sections = splitSections(text);
  const email = text.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i)?.[0] ?? null;
  const phone = text.match(/(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/)?.[0] ?? null;
  const links = [
    ...new Set(
      text.match(/\b(?:https?:\/\/)?(?:www\.)?(?:linkedin\.com\/in|github\.com)\/[\w\-./]+/gi) ?? [],
    ),
  ].slice(0, 10);
  const firstLine = sections.header[0] ?? "";
  const name = /^[\p{L}][\p{L}.'-]+(?: [\p{L}.'-]+){1,3}$/u.test(firstLine) ? firstLine : null;
  const location = sections.header.join(" | ").match(/\b([A-Z][a-zA-Z .]+,\s*[A-Z]{2})\b/)?.[1] ?? null;

  const slugs = findSkillsInText(text);
  const label = (slug: string) => SKILLS_BY_SLUG.get(slug)?.name ?? slug;
  const technicalSkills: string[] = [];
  const programmingLanguages: string[] = [];
  const operatingSystems: string[] = [];
  const tools: string[] = [];
  const certifications: ResumeProfile["certifications"] = [];
  for (const slug of slugs) {
    const definition = SKILLS_BY_SLUG.get(slug);
    if (!definition || definition.category === "professional") continue;
    if (CERT_SLUGS.has(slug))
      certifications.push({
        name: definition.name,
        issuer: slug === "ccna" ? "Cisco" : "CompTIA",
        date: null,
      });
    else if (LANGUAGE_SLUGS.has(slug)) programmingLanguages.push(label(slug));
    else if (definition.category === "operating_systems") operatingSystems.push(label(slug));
    else if (TOOL_SLUGS.has(slug)) tools.push(label(slug));
    else technicalSkills.push(label(slug));
  }
  for (const line of sections.certifications) {
    const certName = line
      .replace(BULLET, "")
      .replace(SINGLE_DATE, "")
      .replace(/[|,–—(-]\s*$/, "")
      .trim();
    if (
      certName &&
      !certifications.some((cert) =>
        findSkillsInText(certName).some((slug) => SKILLS_BY_SLUG.get(slug)?.name === cert.name),
      )
    ) {
      certifications.push({
        name: certName.slice(0, 300),
        issuer: null,
        date: line.match(SINGLE_DATE)?.[1] ?? null,
      });
    }
  }

  // Items the person listed under "Skills" that the taxonomy does not know are kept under their own names.
  for (const line of sections.skills) {
    const [, heading, rest] = line.replace(BULLET, "").match(/^([^:]{2,40}):\s*(.+)$/) ?? [
      null,
      "",
      line.replace(BULLET, ""),
    ];
    const bucket = /language|programming|scripting/i.test(heading)
      ? programmingLanguages
      : /operating|\bos\b|platform/i.test(heading)
        ? operatingSystems
        : /tool|software|application/i.test(heading)
          ? tools
          : technicalSkills;
    for (const item of rest.split(/[,;•|]/).map((part) => part.trim().replace(/\.$/, ""))) {
      if (item.length < 2 || item.length > 40 || item.split(/\s+/).length > 5) continue;
      if (resolveSkill(item) || findSkillsInText(item).length > 0) continue; // already captured under its taxonomy name
      if (!bucket.some((existing) => existing.toLowerCase() === item.toLowerCase())) bucket.push(item);
    }
  }

  const coursework = sections.coursework
    .flatMap((line) =>
      line
        .replace(BULLET, "")
        .replace(/^relevant coursework[:\s]*/i, "")
        .split(/[,;•|]/),
    )
    .map((course) => course.trim())
    .filter((course) => course.length > 2 && course.length <= 160)
    .slice(0, 40);
  const inlineCoursework = text.match(/relevant coursework[:\s]+([^\n]+)/i)?.[1];
  if (coursework.length === 0 && inlineCoursework) {
    coursework.push(
      ...inlineCoursework
        .split(/[,;•|]/)
        .map((course) => course.trim())
        .filter((course) => course.length > 2 && course.length <= 160)
        .slice(0, 40),
    );
  }

  return {
    contact: { name, email, phone, location, links },
    summary: sections.summary.join(" ").slice(0, 2000) || null,
    technicalSkills,
    programmingLanguages,
    operatingSystems,
    tools,
    certifications: certifications.slice(0, 30),
    projects: parseProjects(sections.projects),
    experience: parseExperience(sections.experience),
    education: parseEducation(sections.education),
    coursework,
  };
}

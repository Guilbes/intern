import type { WorkArrangement } from "@/lib/domain/enums";
import type { EducationLevel, ResumeProfile } from "@/lib/domain/schemas";
import { findSkillsInText, skillKey } from "@/lib/skills/match";

export type CandidateProfile = {
  /** Comparable skill keys (catalog slug or custom:<name>) from every skills section and certification. */
  skillKeys: Set<string>;
  /** Skill keys demonstrated in at least one project. */
  projectSkillKeys: Set<string>;
  certificationKeys: Set<string>;
  courseworkText: string;
  projectCount: number;
  educationLevel: EducationLevel | null;
  educationFields: string[];
  graduationDate: Date | null;
  experienceYears: number;
  location: string | null;
  preferredLocations: string[];
  preferredArrangements: WorkArrangement[];
  workAuthorization: string | null;
};

export type UserPreferences = {
  degreeLevel: string | null;
  major: string | null;
  graduationDate: string | null;
  location: string | null;
  preferredLocations: string[];
  preferredArrangements: WorkArrangement[];
  workAuthorization: string | null;
};

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** Parse loose resume dates such as "Jun 2024", "06/2024", "2023" or "Present". */
export function parseLooseDate(value: string | null | undefined, now: Date): Date | null {
  if (!value) return null;
  const text = value.trim().toLowerCase();
  if (!text) return null;
  if (/present|current|now|ongoing/.test(text)) return now;
  const year = text.match(/\b(19|20)\d{2}\b/)?.[0];
  if (!year) return null;
  const monthName = MONTHS.findIndex((month) => text.includes(month));
  const numericMonth = text.match(/\b(0?[1-9]|1[0-2])[/-](?:\d{1,2}[/-])?(19|20)\d{2}\b/)?.[1];
  const month = monthName >= 0 ? monthName : numericMonth ? Number(numericMonth) - 1 : 0;
  return new Date(Date.UTC(Number(year), month, 1));
}

/** Total time across experience entries, in years. Overlapping periods are merged so nothing counts twice. */
export function estimateExperienceYears(experience: ResumeProfile["experience"], now: Date): number {
  const ranges: Array<[number, number]> = [];
  for (const entry of experience) {
    const start = parseLooseDate(entry.startDate, now);
    if (!start) continue;
    const end = parseLooseDate(entry.endDate, now) ?? start;
    const startMs = start.getTime();
    const endMs = Math.min(Math.max(end.getTime(), startMs), now.getTime());
    if (endMs > startMs) ranges.push([startMs, endMs]);
  }
  ranges.sort((a, b) => a[0] - b[0]);
  let total = 0;
  let currentEnd = -Infinity;
  for (const [start, end] of ranges) {
    if (start > currentEnd) {
      total += end - start;
      currentEnd = end;
    } else if (end > currentEnd) {
      total += end - currentEnd;
      currentEnd = end;
    }
  }
  return Math.round((total / (365.25 * 86_400_000)) * 10) / 10;
}

const DEGREE_PATTERNS: ReadonlyArray<[EducationLevel, RegExp]> = [
  ["doctorate", /\b(ph\.?d|doctor)/i],
  ["master", /\b(master|m\.?s\.?\b|m\.?eng|mba)/i],
  ["bachelor", /\b(bachelor|b\.?s\.?\b|b\.?a\.?\b|b\.?sc|undergraduate)/i],
  ["associate", /\b(associate|a\.?a\.?s?\.?\b|a\.?s\.?\b)/i],
  ["high_school", /\b(high school|ged|diploma)\b/i],
];

export const EDUCATION_ORDER: readonly EducationLevel[] = [
  "high_school",
  "associate",
  "bachelor",
  "master",
  "doctorate",
];

function levelFromText(text: string | null): EducationLevel | null {
  if (!text) return null;
  return DEGREE_PATTERNS.find(([, pattern]) => pattern.test(text))?.[0] ?? null;
}

function highest(levels: Array<EducationLevel | null>): EducationLevel | null {
  let best: EducationLevel | null = null;
  for (const level of levels) {
    if (level && (!best || EDUCATION_ORDER.indexOf(level) > EDUCATION_ORDER.indexOf(best))) best = level;
  }
  return best;
}

/** Combine the corrected resume profile with the user's stated preferences into one comparable shape. */
export function buildCandidateProfile(
  resume: ResumeProfile,
  rawText: string,
  preferences: UserPreferences,
  now: Date,
): CandidateProfile {
  const listed = [
    ...resume.technicalSkills,
    ...resume.programmingLanguages,
    ...resume.operatingSystems,
    ...resume.tools,
  ];
  const skillKeys = new Set(listed.map(skillKey));
  const certificationKeys = new Set(
    resume.certifications.map((certification) => skillKey(certification.name)),
  );
  for (const key of certificationKeys) skillKeys.add(key);
  // Professional skills ("customer service") usually live in bullet points rather than a skills list.
  for (const slug of findSkillsInText(rawText)) skillKeys.add(slug);

  const projectSkillKeys = new Set<string>();
  for (const project of resume.projects) {
    for (const technology of project.technologies) projectSkillKeys.add(skillKey(technology));
    for (const slug of findSkillsInText(`${project.name} ${project.description ?? ""}`))
      projectSkillKeys.add(slug);
  }
  for (const key of projectSkillKeys) skillKeys.add(key);

  const profileLevel = (EDUCATION_ORDER as readonly string[]).includes(preferences.degreeLevel ?? "")
    ? (preferences.degreeLevel as EducationLevel)
    : null;
  const educationLevel = highest([
    profileLevel,
    ...resume.education.map((entry) => levelFromText(`${entry.degree ?? ""} ${entry.field ?? ""}`)),
  ]);
  const educationFields = [preferences.major, ...resume.education.map((entry) => entry.field ?? entry.degree)]
    .filter((field): field is string => Boolean(field && field.trim()))
    .map((field) => field.toLowerCase());

  const graduationCandidates = [
    preferences.graduationDate ? new Date(preferences.graduationDate) : null,
    ...resume.education.map((entry) => parseLooseDate(entry.graduationDate, now)),
  ].filter((date): date is Date => date !== null && !Number.isNaN(date.getTime()));
  const graduationDate = graduationCandidates.length
    ? new Date(Math.max(...graduationCandidates.map((date) => date.getTime())))
    : null;

  return {
    skillKeys,
    projectSkillKeys,
    certificationKeys,
    courseworkText: resume.coursework.join(" \n ").toLowerCase(),
    projectCount: resume.projects.length,
    educationLevel,
    educationFields,
    graduationDate,
    experienceYears: estimateExperienceYears(resume.experience, now),
    location: preferences.location ?? resume.contact.location,
    preferredLocations: preferences.preferredLocations,
    preferredArrangements: preferences.preferredArrangements,
    workAuthorization: preferences.workAuthorization,
  };
}

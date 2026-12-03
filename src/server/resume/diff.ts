import type { ResumeProfile } from "@/lib/domain/schemas";
import { skillDisplayName, skillKey } from "@/lib/skills/match";

export type ListDiff = { added: string[]; removed: string[]; unchanged: number };

export type ResumeDiff = {
  skills: ListDiff;
  certifications: ListDiff;
  projects: ListDiff;
  experience: ListDiff;
  education: ListDiff;
  coursework: ListDiff;
  wordCount: { before: number; after: number };
};

function diffLists(
  before: string[],
  after: string[],
  keyOf: (value: string) => string = (value) => value.trim().toLowerCase(),
): ListDiff {
  const beforeMap = new Map(before.map((value) => [keyOf(value), value]));
  const afterMap = new Map(after.map((value) => [keyOf(value), value]));
  const added = [...afterMap].filter(([key]) => !beforeMap.has(key)).map(([, value]) => value);
  const removed = [...beforeMap].filter(([key]) => !afterMap.has(key)).map(([, value]) => value);
  return { added, removed, unchanged: [...afterMap.keys()].filter((key) => beforeMap.has(key)).length };
}

function allSkills(profile: ResumeProfile): string[] {
  return [
    ...profile.technicalSkills,
    ...profile.programmingLanguages,
    ...profile.operatingSystems,
    ...profile.tools,
  ];
}

function countWords(text: string | null): number {
  return (text ?? "").split(/\s+/).filter(Boolean).length;
}

/** What changed between an older and a newer resume version. */
export function diffResumes(
  older: { profile: ResumeProfile; rawText: string | null },
  newer: { profile: ResumeProfile; rawText: string | null },
): ResumeDiff {
  const skills = diffLists(allSkills(older.profile), allSkills(newer.profile), skillKey);
  return {
    skills: {
      ...skills,
      added: skills.added.map((name) => skillDisplayName(skillKey(name), name)),
      removed: skills.removed.map((name) => skillDisplayName(skillKey(name), name)),
    },
    certifications: diffLists(
      older.profile.certifications.map((c) => c.name),
      newer.profile.certifications.map((c) => c.name),
      skillKey,
    ),
    projects: diffLists(
      older.profile.projects.map((p) => p.name),
      newer.profile.projects.map((p) => p.name),
    ),
    experience: diffLists(
      older.profile.experience.map((e) => [e.title, e.organization].filter(Boolean).join(" at ")),
      newer.profile.experience.map((e) => [e.title, e.organization].filter(Boolean).join(" at ")),
    ),
    education: diffLists(
      older.profile.education.map((e) => [e.degree, e.institution].filter(Boolean).join(", ")),
      newer.profile.education.map((e) => [e.degree, e.institution].filter(Boolean).join(", ")),
    ),
    coursework: diffLists(older.profile.coursework, newer.profile.coursework),
    wordCount: { before: countWords(older.rawText), after: countWords(newer.rawText) },
  };
}

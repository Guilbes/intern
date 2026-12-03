import type { SkillCategory, SkillDifficulty, SkillStatus } from "@/lib/domain/enums";
import type { LearningResource } from "@/lib/skills/taxonomy";

export type Importance = "high" | "medium" | "low" | "none";

export type RoadmapSkill = {
  id: string;
  slug: string;
  name: string;
  category: SkillCategory;
  difficulty: SkillDifficulty;
  resources: LearningResource[];
  requiredCount: number;
  preferredCount: number;
  listingCount: number;
  importance: Importance;
  status: SkillStatus;
  proficiency: number;
  onResume: boolean;
  notes: string | null;
  linkedProjects: string[];
  priority: number;
};

export function importanceFor(listingCount: number, totalListings: number): Importance {
  if (listingCount === 0 || totalListings === 0) return "none";
  const share = listingCount / totalListings;
  if (share >= 0.25) return "high";
  if (share >= 0.1) return "medium";
  return "low";
}

const EASE: Record<SkillDifficulty, number> = { beginner: 1.2, intermediate: 1, advanced: 0.8 };

/**
 * How much learning this skill would help right now. Demand comes only from real, active
 * listings: a skill nobody asks for scores zero and is never recommended.
 */
export function priorityScore(
  skill: Pick<RoadmapSkill, "requiredCount" | "preferredCount" | "difficulty" | "status" | "onResume">,
): number {
  if (skill.onResume || skill.status === "completed") return 0;
  const demand = skill.requiredCount + skill.preferredCount * 0.5;
  if (demand === 0) return 0;
  const inProgressBoost = skill.status === "learning" ? 1.15 : 1;
  return Math.round(demand * EASE[skill.difficulty] * inProgressBoost * 100) / 100;
}

/** Skills to learn next, most valuable first. */
export function recommendSkills(skills: readonly RoadmapSkill[], limit = 6): RoadmapSkill[] {
  return skills
    .filter((skill) => skill.priority > 0)
    .sort((a, b) => b.priority - a.priority || a.name.localeCompare(b.name))
    .slice(0, limit);
}

export function recommendationReason(skill: RoadmapSkill, totalListings: number): string {
  const share = totalListings > 0 ? Math.round((skill.listingCount / totalListings) * 100) : 0;
  const parts = [
    `Requested by ${skill.listingCount} of ${totalListings} active internships in your categories (${share}%)`,
  ];
  if (skill.requiredCount > 0) parts.push(`required in ${skill.requiredCount}`);
  parts.push(`${skill.difficulty} difficulty`);
  if (skill.status === "learning") parts.push("you are already learning it");
  return `${parts.join(", ")}.`;
}

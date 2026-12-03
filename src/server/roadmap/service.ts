import "server-only";
import { z } from "zod";
import { SUBMITTED_STATUSES } from "@/lib/domain/enums";
import { weekStart } from "@/lib/dates";
import { resolveSkill } from "@/lib/skills/match";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import { importanceFor, priorityScore, recommendSkills, type RoadmapSkill } from "./priorities";

const resourcesSchema = z.array(z.object({ title: z.string(), url: z.string() })).catch([]);
const projectsSchema = z.array(z.string()).catch([]);

export type Roadmap = {
  skills: RoadmapSkill[];
  recommended: RoadmapSkill[];
  totalListings: number;
  hasResume: boolean;
};

/** Skill demand from active listings in the user's categories, joined with their own progress. */
export async function getRoadmap(client: AppSupabaseClient, userId: string): Promise<Roadmap> {
  const { data: profile, error: profileError } = await client
    .from("profiles")
    .select("preferred_categories")
    .eq("id", userId)
    .maybeSingle();
  if (profileError) throw new Error(`Could not load profile: ${profileError.message}`);
  const categories = profile?.preferred_categories?.length ? profile.preferred_categories : null;

  let countQuery = client
    .from("internship_listings")
    .select("id", { count: "exact", head: true })
    .eq("status", "active");
  if (categories) countQuery = countQuery.in("category", categories);

  const [skillsResult, demandResult, progressResult, resumeSkillsResult, countResult] = await Promise.all([
    client.from("skills").select("*").order("name"),
    client.rpc("get_skill_demand", categories ? { p_categories: categories } : {}),
    client.from("user_skill_progress").select("*").eq("user_id", userId),
    client
      .from("resume_skills")
      .select("name, skill_id, resume_versions!inner(is_primary)")
      .eq("user_id", userId)
      .eq("resume_versions.is_primary", true),
    countQuery,
  ]);
  for (const result of [skillsResult, demandResult, progressResult, resumeSkillsResult, countResult]) {
    if (result.error) throw new Error(`Could not load roadmap data: ${result.error.message}`);
  }

  const demand = new Map((demandResult.data ?? []).map((row) => [row.skill_id, row]));
  const progress = new Map((progressResult.data ?? []).map((row) => [row.skill_id, row]));
  const resumeSkillIds = new Set<string>();
  const resumeSlugs = new Set<string>();
  for (const row of resumeSkillsResult.data ?? []) {
    if (row.skill_id) resumeSkillIds.add(row.skill_id);
    const slug = resolveSkill(row.name);
    if (slug) resumeSlugs.add(slug);
  }
  const totalListings = countResult.count ?? 0;

  const skills: RoadmapSkill[] = (skillsResult.data ?? []).map((skill) => {
    const d = demand.get(skill.id);
    const p = progress.get(skill.id);
    const base = {
      id: skill.id,
      slug: skill.slug,
      name: skill.name,
      category: skill.category,
      difficulty: skill.difficulty,
      resources: resourcesSchema.parse(skill.resources),
      requiredCount: d?.required_count ?? 0,
      preferredCount: d?.preferred_count ?? 0,
      listingCount: d?.listing_count ?? 0,
      importance: importanceFor(d?.listing_count ?? 0, totalListings),
      status: p?.status ?? "not_started",
      proficiency: p?.proficiency ?? 0,
      onResume: resumeSkillIds.has(skill.id) || resumeSlugs.has(skill.slug),
      notes: p?.notes ?? null,
      linkedProjects: projectsSchema.parse(p?.linked_projects ?? []),
    } satisfies Omit<RoadmapSkill, "priority">;
    return { ...base, priority: priorityScore(base) };
  });

  return {
    skills,
    recommended: recommendSkills(skills),
    totalListings,
    hasResume: (resumeSkillsResult.data ?? []).length > 0,
  };
}

/** Record this week's standing so qualification progress can be charted over time. */
export async function upsertProgressSnapshot(
  client: AppSupabaseClient,
  userId: string,
  now: Date = new Date(),
): Promise<void> {
  const [progress, goals, certifications, matches, applications, profile] = await Promise.all([
    client.from("user_skill_progress").select("status").eq("user_id", userId),
    client
      .from("learning_goals")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("status", "completed"),
    client
      .from("user_certifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("status", "earned"),
    client
      .from("resume_matches")
      .select("score, internship_listings!inner(status)")
      .eq("user_id", userId)
      .eq("internship_listings.status", "active"),
    client
      .from("applications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .in("status", [...SUBMITTED_STATUSES]),
    client.from("profiles").select("strong_match_threshold").eq("id", userId).maybeSingle(),
  ]);
  for (const result of [progress, goals, certifications, matches, applications, profile]) {
    if (result.error) throw new Error(`Could not compute progress snapshot: ${result.error.message}`);
  }
  const scores = (matches.data ?? []).map((row) => row.score);
  const threshold = profile.data?.strong_match_threshold ?? 70;
  const { error } = await client.from("progress_snapshots").upsert(
    {
      user_id: userId,
      week_start: weekStart(now),
      skills_completed: (progress.data ?? []).filter((row) => row.status === "completed").length,
      skills_learning: (progress.data ?? []).filter((row) => row.status === "learning").length,
      goals_completed: goals.count ?? 0,
      certifications_earned: certifications.count ?? 0,
      average_match_score: scores.length
        ? Number((scores.reduce((sum, score) => sum + score, 0) / scores.length).toFixed(2))
        : null,
      qualified_listings: scores.filter((score) => score >= threshold).length,
      applications_submitted: applications.count ?? 0,
      updated_at: now.toISOString(),
    },
    { onConflict: "user_id,week_start" },
  );
  if (error) throw new Error(`Could not store progress snapshot: ${error.message}`);
}

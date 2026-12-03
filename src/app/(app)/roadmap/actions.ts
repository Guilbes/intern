"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { CERTIFICATION_STATUSES, GOAL_STATUSES, SKILL_STATUSES } from "@/lib/domain/enums";
import type { ActionResult } from "@/lib/result";
import { createAdminClient } from "@/lib/supabase/admin";
import { runAction, UserError } from "@/server/action";
import { createNotifications } from "@/server/notifications/service";
import { upsertProgressSnapshot } from "@/server/roadmap/service";

const uuid = z.uuid();
const optionalDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date.")
  .nullable()
  .or(z.literal("").transform(() => null));
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep this under ${max} characters.`)
    .transform((value) => value || null)
    .nullable();
const optionalUrl = z
  .string()
  .trim()
  .max(500)
  .refine(
    (value) => value === "" || /^https?:\/\/\S+$/i.test(value),
    "Enter a link that starts with http:// or https://.",
  )
  .transform((value) => value || null)
  .nullable();

function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success)
    throw new UserError(parsed.error.issues[0]?.message ?? "Please check the form and try again.");
  return parsed.data;
}

function refresh() {
  revalidatePath("/roadmap");
  revalidatePath("/dashboard");
}

const skillProgressSchema = z.object({
  skillId: uuid,
  status: z.enum(SKILL_STATUSES),
  proficiency: z.number().int().min(0).max(4),
  notes: optionalText(4000),
  linkedProjects: z.array(z.string().trim().min(1).max(200)).max(20),
});

export async function saveSkillProgress(input: z.input<typeof skillProgressSchema>): Promise<ActionResult> {
  return runAction("skill-progress", async ({ supabase, user }) => {
    const data = parse(skillProgressSchema, input);
    const { data: existing } = await supabase
      .from("user_skill_progress")
      .select("status, started_at, completed_at")
      .eq("user_id", user.id)
      .eq("skill_id", data.skillId)
      .maybeSingle();
    const now = new Date().toISOString();
    const { error } = await supabase.from("user_skill_progress").upsert(
      {
        user_id: user.id,
        skill_id: data.skillId,
        status: data.status,
        proficiency: data.proficiency,
        notes: data.notes,
        linked_projects: data.linkedProjects,
        started_at: data.status === "not_started" ? null : (existing?.started_at ?? now),
        completed_at: data.status === "completed" ? (existing?.completed_at ?? now) : null,
      },
      { onConflict: "user_id,skill_id" },
    );
    if (error) throw new Error(`Could not save skill progress: ${error.message}`);
    await upsertProgressSnapshot(supabase, user.id);
    refresh();
  });
}

const goalSchema = z.object({
  title: z.string().trim().min(1, "Give the goal a title.").max(200),
  skillId: uuid.nullable(),
  targetDate: optionalDate,
  notes: optionalText(4000),
});

export async function createGoal(input: z.input<typeof goalSchema>): Promise<ActionResult> {
  return runAction("goal-create", async ({ supabase, user }) => {
    const data = parse(goalSchema, input);
    const { count } = await supabase
      .from("learning_goals")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id);
    if ((count ?? 0) >= 200)
      throw new UserError("You have reached the limit of 200 goals. Delete some you no longer need.");
    const { error } = await supabase
      .from("learning_goals")
      .insert({
        user_id: user.id,
        title: data.title,
        skill_id: data.skillId,
        target_date: data.targetDate,
        notes: data.notes,
      });
    if (error) throw new Error(`Could not create the goal: ${error.message}`);
    refresh();
  });
}

const goalUpdateSchema = z.object({
  id: uuid,
  title: z.string().trim().min(1, "Give the goal a title.").max(200),
  targetDate: optionalDate,
  notes: optionalText(4000),
  progress: z.number().int().min(0).max(100),
  status: z.enum(GOAL_STATUSES),
});

export async function updateGoal(input: z.input<typeof goalUpdateSchema>): Promise<ActionResult> {
  return runAction("goal-update", async ({ supabase, user }) => {
    const data = parse(goalUpdateSchema, input);
    const { data: before, error: loadError } = await supabase
      .from("learning_goals")
      .select("status, completed_at")
      .eq("id", data.id)
      .eq("user_id", user.id)
      .maybeSingle();
    if (loadError) throw new Error(`Could not load the goal: ${loadError.message}`);
    if (!before) throw new UserError("That goal no longer exists.");
    // Reaching 100% completes an active goal; a completed goal always reads 100%.
    const status = data.status === "active" && data.progress === 100 ? "completed" : data.status;
    const progress = status === "completed" ? 100 : data.progress;
    const { error } = await supabase
      .from("learning_goals")
      .update({
        title: data.title,
        target_date: data.targetDate,
        notes: data.notes,
        progress,
        status,
        completed_at: status === "completed" ? (before.completed_at ?? new Date().toISOString()) : null,
      })
      .eq("id", data.id)
      .eq("user_id", user.id);
    if (error) throw new Error(`Could not update the goal: ${error.message}`);
    if (status === "completed" && before.status !== "completed") {
      await createNotifications(createAdminClient(), [
        {
          userId: user.id,
          type: "goal_completed",
          title: `Goal completed: ${data.title}`,
          body: "Add what you learned to your resume so your matches reflect it.",
          link: "/roadmap",
          dedupeKey: `goal:${data.id}`,
        },
      ]);
    }
    await upsertProgressSnapshot(supabase, user.id);
    refresh();
  });
}

export async function deleteGoal(id: string): Promise<ActionResult> {
  return runAction("goal-delete", async ({ supabase, user }) => {
    const { error } = await supabase
      .from("learning_goals")
      .delete()
      .eq("id", parse(uuid, id))
      .eq("user_id", user.id);
    if (error) throw new Error(`Could not delete the goal: ${error.message}`);
    await upsertProgressSnapshot(supabase, user.id);
    refresh();
  });
}

const certificationSchema = z.object({
  id: uuid.optional(),
  name: z.string().trim().min(1, "Enter the certification name.").max(200),
  issuer: optionalText(200),
  status: z.enum(CERTIFICATION_STATUSES),
  targetDate: optionalDate,
  earnedAt: optionalDate,
  credentialUrl: optionalUrl,
});

export async function saveCertification(input: z.input<typeof certificationSchema>): Promise<ActionResult> {
  return runAction("certification-save", async ({ supabase, user }) => {
    const data = parse(certificationSchema, input);
    const row = {
      name: data.name,
      issuer: data.issuer,
      status: data.status,
      target_date: data.status === "earned" ? null : data.targetDate,
      earned_at: data.status === "earned" ? (data.earnedAt ?? new Date().toISOString().slice(0, 10)) : null,
      credential_url: data.credentialUrl,
    };
    if (data.id) {
      const { data: updated, error } = await supabase
        .from("user_certifications")
        .update(row)
        .eq("id", data.id)
        .eq("user_id", user.id)
        .select("id");
      if (error) throw new Error(`Could not update the certification: ${error.message}`);
      if (updated.length === 0) throw new UserError("That certification no longer exists.");
    } else {
      const { count } = await supabase
        .from("user_certifications")
        .select("id", { count: "exact", head: true })
        .eq("user_id", user.id);
      if ((count ?? 0) >= 100) throw new UserError("You have reached the limit of 100 certifications.");
      const { error } = await supabase.from("user_certifications").insert({ ...row, user_id: user.id });
      if (error) throw new Error(`Could not add the certification: ${error.message}`);
    }
    await upsertProgressSnapshot(supabase, user.id);
    refresh();
  });
}

export async function deleteCertification(id: string): Promise<ActionResult> {
  return runAction("certification-delete", async ({ supabase, user }) => {
    const { error } = await supabase
      .from("user_certifications")
      .delete()
      .eq("id", parse(uuid, id))
      .eq("user_id", user.id);
    if (error) throw new Error(`Could not delete the certification: ${error.message}`);
    await upsertProgressSnapshot(supabase, user.id);
    refresh();
  });
}

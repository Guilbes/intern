"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { INTERNSHIP_CATEGORIES, NOTIFICATION_TYPES, WORK_ARRANGEMENTS } from "@/lib/domain/enums";
import type { ActionResult } from "@/lib/result";
import { createAdminClient } from "@/lib/supabase/admin";
import { runAction, UserError } from "@/server/action";
import { findOrCreateCompany } from "@/server/research/companies";
import { parseAtsUrl } from "@/server/research/normalize";
import { fetchAtsFeed, fetchGreenhouseBoardName, isValidBoardToken } from "@/server/research/sources/ats";
import { RESUME_BUCKET, refreshDerivedData } from "@/server/resume/service";

const MAX_FOLLOWED_COMPANIES = 50;

function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success)
    throw new UserError(parsed.error.issues[0]?.message ?? "Please check the form and try again.");
  return parsed.data;
}

const blankToNull = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep this under ${max} characters.`)
    .transform((value) => value || null);

const profileSchema = z.object({
  fullName: blankToNull(120),
  school: blankToNull(160),
  major: blankToNull(160),
  degreeLevel: z
    .enum(["high_school", "associate", "bachelor", "master", "doctorate", "bootcamp", "other"])
    .nullable(),
  graduationDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid graduation date.")
    .nullable(),
  location: blankToNull(160),
  workAuthorization: z
    .enum(["us_citizen", "permanent_resident", "visa_requires_sponsorship", "visa_no_sponsorship", "other"])
    .nullable(),
  careerGoal: blankToNull(1000),
});
export type ProfileInput = z.input<typeof profileSchema>;

export async function saveProfile(input: ProfileInput): Promise<ActionResult> {
  return runAction("settings-profile", async ({ supabase, user }) => {
    const data = parse(profileSchema, input);
    const { error } = await supabase
      .from("profiles")
      .update({
        full_name: data.fullName,
        school: data.school,
        major: data.major,
        degree_level: data.degreeLevel,
        graduation_date: data.graduationDate,
        location: data.location,
        work_authorization: data.workAuthorization,
        career_goal: data.careerGoal,
      })
      .eq("id", user.id);
    if (error) throw new Error(`Could not save profile: ${error.message}`);
    // Degree, graduation date, location and work authorization all feed the match score.
    await refreshDerivedData(supabase, user.id);
    revalidatePath("/", "layout");
  });
}

const preferencesSchema = z.object({
  categories: z.array(z.enum(INTERNSHIP_CATEGORIES)).min(1, "Choose at least one type of internship."),
  arrangements: z.array(z.enum(WORK_ARRANGEMENTS)).min(1, "Choose at least one work arrangement."),
  locations: z.array(z.string().trim().min(1).max(100)).max(15, "List up to 15 locations."),
  strongMatchThreshold: z
    .number()
    .int()
    .min(40, "The threshold must be between 40 and 95.")
    .max(95, "The threshold must be between 40 and 95."),
});
export type PreferencesInput = z.input<typeof preferencesSchema>;

export async function savePreferences(input: PreferencesInput): Promise<ActionResult> {
  return runAction("settings-preferences", async ({ supabase, user }) => {
    const data = parse(preferencesSchema, input);
    const { error } = await supabase
      .from("profiles")
      .update({
        preferred_categories: [...new Set(data.categories)],
        preferred_arrangements: [...new Set(data.arrangements)],
        preferred_locations: [...new Set(data.locations)],
        strong_match_threshold: data.strongMatchThreshold,
      })
      .eq("id", user.id);
    if (error) throw new Error(`Could not save preferences: ${error.message}`);
    await refreshDerivedData(supabase, user.id);
    revalidatePath("/", "layout");
  });
}

const notificationSchema = z.object({
  emailNotifications: z.boolean(),
  weeklyResearchEnabled: z.boolean(),
  mutedTypes: z.array(z.enum(NOTIFICATION_TYPES)),
});
export type NotificationSettingsInput = z.input<typeof notificationSchema>;

export async function saveNotificationSettings(input: NotificationSettingsInput): Promise<ActionResult> {
  return runAction("settings-notifications", async ({ supabase, user }) => {
    const data = parse(notificationSchema, input);
    const { error } = await supabase
      .from("profiles")
      .update({
        email_notifications: data.emailNotifications,
        weekly_research_enabled: data.weeklyResearchEnabled,
        muted_notification_types: [...new Set(data.mutedTypes)],
      })
      .eq("id", user.id);
    if (error) throw new Error(`Could not save notification settings: ${error.message}`);
    revalidatePath("/settings");
    revalidatePath("/research");
  });
}

/**
 * Follow a company by the address of its official job board. The board is read once before it is
 * accepted, so a mistyped or closed board is rejected instead of silently never returning results.
 */
export async function followCompany(
  boardAddress: string,
): Promise<ActionResult<{ name: string; openPostings: number }>> {
  return runAction(
    "settings-follow-company",
    async ({ supabase, user }) => {
      const address = parse(
        z.string().trim().min(1, "Paste the address of the company's job board.").max(500),
        boardAddress,
      );
      const reference = parseAtsUrl(/^https?:\/\//i.test(address) ? address : `https://${address}`);
      if (!reference || !isValidBoardToken(reference.boardToken)) {
        throw new UserError(
          "That is not a job board this app can read. Paste a link that starts with boards.greenhouse.io, job-boards.greenhouse.io, jobs.lever.co or jobs.ashbyhq.com.",
        );
      }
      const { count } = await supabase
        .from("user_company_watchlist")
        .select("company_id", { count: "exact", head: true })
        .eq("user_id", user.id);
      if ((count ?? 0) >= MAX_FOLLOWED_COMPANIES)
        throw new UserError(`You can follow up to ${MAX_FOLLOWED_COMPANIES} companies. Remove one first.`);

      // The display name comes from the board itself or its identifier, never from user input, so a
      // company in the shared catalog cannot be given a misleading name.
      const fallbackName = reference.boardToken
        .replace(/[-_.]+/g, " ")
        .replace(/\b\w/g, (letter) => letter.toUpperCase());
      const feed = await fetchAtsFeed(reference.provider, reference.boardToken, fallbackName);
      if (feed.status === "not_found")
        throw new UserError(
          "No job board exists at that address. Check the link on the company's careers page.",
        );
      if (feed.status === "error")
        throw new UserError(
          `The job board could not be read right now (${feed.error}). Nothing was saved; try again later.`,
        );

      const name =
        (reference.provider === "greenhouse" ? await fetchGreenhouseBoardName(reference.boardToken) : null) ??
        fallbackName;
      const company = await findOrCreateCompany(createAdminClient(), {
        name,
        ats: { provider: reference.provider, boardToken: reference.boardToken },
        createdBy: user.id,
      });
      const { error } = await supabase
        .from("user_company_watchlist")
        .upsert(
          { user_id: user.id, company_id: company.id },
          { onConflict: "user_id,company_id", ignoreDuplicates: true },
        );
      if (error) throw new Error(`Could not follow the company: ${error.message}`);
      revalidatePath("/settings");
      return { name: company.name, openPostings: feed.postings.length };
    },
    { limit: 10, windowSeconds: 3600 },
  );
}

export async function unfollowCompany(companyId: string): Promise<ActionResult> {
  return runAction("settings-unfollow-company", async ({ supabase, user }) => {
    const { error } = await supabase
      .from("user_company_watchlist")
      .delete()
      .eq("user_id", user.id)
      .eq("company_id", parse(z.uuid(), companyId));
    if (error) throw new Error(`Could not unfollow the company: ${error.message}`);
    revalidatePath("/settings");
  });
}

/** Permanently delete the account: stored resume files first, then the user, which cascades to every owned row. */
export async function deleteAccount(confirmation: string): Promise<ActionResult> {
  return runAction(
    "settings-delete-account",
    async ({ supabase, user }) => {
      if (confirmation.trim() !== "DELETE") throw new UserError("Type DELETE to confirm.");
      const admin = createAdminClient();
      for (;;) {
        const { data: files, error } = await admin.storage.from(RESUME_BUCKET).list(user.id, { limit: 100 });
        if (error) throw new Error(`Could not list resume files: ${error.message}`);
        if (!files || files.length === 0) break;
        const { error: removeError } = await admin.storage
          .from(RESUME_BUCKET)
          .remove(files.map((file) => `${user.id}/${file.name}`));
        if (removeError) throw new Error(`Could not delete resume files: ${removeError.message}`);
      }
      const { error } = await admin.auth.admin.deleteUser(user.id);
      if (error) throw new Error(`Could not delete the account: ${error.message}`);
      await supabase.auth.signOut({ scope: "local" });
      redirect("/login");
    },
    { limit: 5, windowSeconds: 3600 },
  );
}

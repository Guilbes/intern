"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { APPLICATION_STATUSES } from "@/lib/domain/enums";
import { toIsoDate } from "@/lib/dates";
import type { ActionResult } from "@/lib/result";
import { runAction, UserError } from "@/server/action";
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
  .max(1000)
  .refine(
    (value) => value === "" || /^https?:\/\/\S+$/i.test(value),
    "Enter a link that starts with http:// or https://.",
  )
  .transform((value) => value || null)
  .nullable();

const applicationSchema = z.object({
  companyName: z.string().trim().min(1, "Enter the company.").max(200),
  title: z.string().trim().min(1, "Enter the internship title.").max(300),
  status: z.enum(APPLICATION_STATUSES),
  appliedAt: optionalDate,
  deadline: optionalDate,
  applicationUrl: optionalUrl,
  resumeVersionId: uuid.nullable().or(z.literal("").transform(() => null)),
  contactName: optionalText(200),
  contactEmail: z
    .string()
    .trim()
    .max(320)
    .refine((value) => value === "" || z.email().safeParse(value).success, "Enter a valid email address.")
    .transform((value) => value || null)
    .nullable(),
  notes: optionalText(8000),
});
export type ApplicationInput = z.input<typeof applicationSchema>;

function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success)
    throw new UserError(parsed.error.issues[0]?.message ?? "Please check the form and try again.");
  return parsed.data;
}

function refresh(id?: string) {
  revalidatePath("/applications");
  if (id) revalidatePath(`/applications/${id}`);
  revalidatePath("/dashboard");
  revalidatePath("/internships");
}

function toRow(data: z.output<typeof applicationSchema>) {
  const submitted =
    data.status !== "interested" && data.status !== "saved" && data.status !== "planning_to_apply";
  return {
    company_name: data.companyName,
    title: data.title,
    status: data.status,
    // Recording a submitted status without a date assumes it was submitted today; the user can correct it.
    applied_at: data.appliedAt ?? (submitted ? toIsoDate(new Date()) : null),
    deadline: data.deadline,
    application_url: data.applicationUrl,
    resume_version_id: data.resumeVersionId,
    contact_name: data.contactName,
    contact_email: data.contactEmail,
    notes: data.notes,
  };
}

/** Add an application by hand, for example one found on Handshake or at a career fair. */
export async function createApplication(input: ApplicationInput): Promise<ActionResult<{ id: string }>> {
  return runAction("application-create", async ({ supabase, user }) => {
    const data = parse(applicationSchema, input);
    const { count } = await supabase
      .from("applications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id);
    if ((count ?? 0) >= 1000) throw new UserError("You have reached the limit of 1000 tracked applications.");
    const { data: created, error } = await supabase
      .from("applications")
      .insert({ ...toRow(data), user_id: user.id })
      .select("id")
      .single();
    if (error) throw new Error(`Could not add the application: ${error.message}`);
    await upsertProgressSnapshot(supabase, user.id);
    refresh();
    return { id: created.id };
  });
}

export async function updateApplication(id: string, input: ApplicationInput): Promise<ActionResult> {
  return runAction("application-update", async ({ supabase, user }) => {
    const data = parse(applicationSchema, input);
    const { data: updated, error } = await supabase
      .from("applications")
      .update(toRow(data))
      .eq("id", parse(uuid, id))
      .eq("user_id", user.id)
      .select("id");
    if (error) throw new Error(`Could not save the application: ${error.message}`);
    if (updated.length === 0) throw new UserError("That application no longer exists.");
    await upsertProgressSnapshot(supabase, user.id);
    refresh(id);
  });
}

/** Record a new status. This is the user's own bookkeeping: nothing is sent to the employer. */
export async function setApplicationStatus(id: string, status: string): Promise<ActionResult> {
  return runAction("application-status", async ({ supabase, user }) => {
    const next = parse(z.enum(APPLICATION_STATUSES), status);
    const { data: current, error: loadError } = await supabase
      .from("applications")
      .select("applied_at")
      .eq("id", parse(uuid, id))
      .eq("user_id", user.id)
      .maybeSingle();
    if (loadError) throw new Error(`Could not load the application: ${loadError.message}`);
    if (!current) throw new UserError("That application no longer exists.");
    const submitted = next !== "interested" && next !== "saved" && next !== "planning_to_apply";
    const { error } = await supabase
      .from("applications")
      .update({ status: next, applied_at: current.applied_at ?? (submitted ? toIsoDate(new Date()) : null) })
      .eq("id", id)
      .eq("user_id", user.id);
    if (error) throw new Error(`Could not update the status: ${error.message}`);
    await upsertProgressSnapshot(supabase, user.id);
    refresh(id);
  });
}

export async function deleteApplication(id: string): Promise<ActionResult> {
  return runAction("application-delete", async ({ supabase, user }) => {
    const { error } = await supabase
      .from("applications")
      .delete()
      .eq("id", parse(uuid, id))
      .eq("user_id", user.id);
    if (error) throw new Error(`Could not delete the application: ${error.message}`);
    await upsertProgressSnapshot(supabase, user.id);
    refresh();
    redirect("/applications");
  });
}

const eventSchema = z.object({
  applicationId: uuid,
  kind: z.enum(["interview", "follow_up", "note"]),
  title: z.string().trim().min(1, "Describe the event.").max(200),
  // A local date-time from the browser plus its UTC offset in minutes, so the stored instant is exact.
  scheduledAt: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Choose a date and time.")
    .nullable()
    .or(z.literal("").transform(() => null)),
  timezoneOffsetMinutes: z.number().int().min(-840).max(840),
  notes: optionalText(4000),
});

export async function addApplicationEvent(input: z.input<typeof eventSchema>): Promise<ActionResult> {
  return runAction("application-event", async ({ supabase, user }) => {
    const data = parse(eventSchema, input);
    if (data.kind !== "note" && !data.scheduledAt) throw new UserError("Choose a date and time.");
    const { data: application } = await supabase
      .from("applications")
      .select("id")
      .eq("id", data.applicationId)
      .eq("user_id", user.id)
      .maybeSingle();
    if (!application) throw new UserError("That application no longer exists.");
    const scheduled = data.scheduledAt
      ? new Date(
          new Date(`${data.scheduledAt}:00Z`).getTime() + data.timezoneOffsetMinutes * 60_000,
        ).toISOString()
      : null;
    const { error } = await supabase.from("application_events").insert({
      application_id: data.applicationId,
      user_id: user.id,
      kind: data.kind,
      title: data.title,
      scheduled_at: scheduled,
      notes: data.notes,
    });
    if (error) throw new Error(`Could not add the event: ${error.message}`);
    refresh(data.applicationId);
  });
}

export async function deleteApplicationEvent(eventId: string, applicationId: string): Promise<ActionResult> {
  return runAction("application-event-delete", async ({ supabase, user }) => {
    // Status history is part of the record and cannot be removed piecemeal.
    const { error } = await supabase
      .from("application_events")
      .delete()
      .eq("id", parse(uuid, eventId))
      .eq("user_id", user.id)
      .neq("kind", "status_change");
    if (error) throw new Error(`Could not delete the event: ${error.message}`);
    refresh(parse(uuid, applicationId));
  });
}

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { ActionResult } from "@/lib/result";
import { runAction, UserError } from "@/server/action";
import {
  deleteVersion,
  renameVersion,
  reparseVersion,
  resetProfileCorrections,
  saveProfileCorrections,
  setPrimaryVersion,
} from "@/server/resume/service";

const id = z.uuid();
const label = z.string().trim().min(1, "Enter a name.").max(120, "Keep the name under 120 characters.");

function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new UserError(parsed.error.issues[0]?.message ?? "Invalid input.");
  return parsed.data;
}

function refresh(versionId?: string) {
  revalidatePath("/resumes");
  if (versionId) revalidatePath(`/resumes/${versionId}`);
  revalidatePath("/dashboard");
}

export async function renameResumeVersion(versionId: string, newLabel: string): Promise<ActionResult> {
  return runAction("resume-rename", async ({ supabase, user }) => {
    await renameVersion(supabase, user.id, parse(id, versionId), parse(label, newLabel));
    refresh(versionId);
  });
}

export async function setPrimaryResume(versionId: string): Promise<ActionResult> {
  return runAction("resume-primary", async ({ supabase, user }) => {
    await setPrimaryVersion(supabase, user.id, parse(id, versionId));
    refresh(versionId);
  });
}

export async function deleteResumeVersion(versionId: string, redirectAfter = false): Promise<ActionResult> {
  return runAction("resume-delete", async ({ supabase, user }) => {
    await deleteVersion(supabase, user.id, parse(id, versionId));
    refresh();
    if (redirectAfter) redirect("/resumes");
  });
}

/** `profile` is the full corrected data; it is validated against the resume schema in the service. */
export async function saveResumeCorrections(versionId: string, profile: unknown): Promise<ActionResult> {
  return runAction("resume-correct", async ({ supabase, user }) => {
    await saveProfileCorrections(supabase, user.id, parse(id, versionId), profile);
    refresh(versionId);
  });
}

export async function resetResumeCorrections(versionId: string): Promise<ActionResult> {
  return runAction("resume-reset", async ({ supabase, user }) => {
    await resetProfileCorrections(supabase, user.id, parse(id, versionId));
    refresh(versionId);
  });
}

export async function reparseResumeVersion(versionId: string): Promise<ActionResult<"parsed" | "failed">> {
  return runAction(
    "resume-reparse",
    async ({ supabase, user }) => {
      const status = await reparseVersion(supabase, user.id, parse(id, versionId));
      refresh(versionId);
      return status;
    },
    { limit: 10, windowSeconds: 600 },
  );
}

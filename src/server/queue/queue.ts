import "server-only";
import type { Row } from "@/lib/domain/enums";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/supabase/database.types";

export type JobRow = Row<"jobs">;

export type JobType =
  | "discover_ats"
  | "discover_search"
  | "discover_usajobs"
  | "collect_evidence"
  | "verify_listings"
  | "update_users"
  | "finalize";

/** Order in which the stages of a research run execute. */
export const STAGE = { discover: 0, evidence: 1, verify: 2, users: 3, finalize: 4 } as const;

export type NewJob = {
  runId: string;
  userId?: string | null;
  type: JobType;
  stage: number;
  payload?: Json;
  maxAttempts?: number;
};

export async function enqueueJobs(admin: AppSupabaseClient, jobs: NewJob[]): Promise<void> {
  if (jobs.length === 0) return;
  const { error } = await admin.from("jobs").insert(
    jobs.map((job) => ({
      run_id: job.runId,
      user_id: job.userId ?? null,
      type: job.type,
      stage: job.stage,
      payload: job.payload ?? {},
      max_attempts: job.maxAttempts ?? 3,
    })),
  );
  if (error) throw new Error(`Could not enqueue jobs: ${error.message}`);
}

export async function claimNextJob(admin: AppSupabaseClient): Promise<JobRow | null> {
  const { data, error } = await admin.rpc("claim_next_job", { p_lock_timeout_seconds: 600 });
  if (error) throw new Error(`Could not claim a job: ${error.message}`);
  return data?.[0] ?? null;
}

export async function completeJob(admin: AppSupabaseClient, jobId: string, result: Json): Promise<void> {
  const { error } = await admin
    .from("jobs")
    .update({
      status: "succeeded",
      finished_at: new Date().toISOString(),
      locked_at: null,
      result,
      last_error: null,
    })
    .eq("id", jobId);
  if (error) throw new Error(`Could not complete job ${jobId}: ${error.message}`);
}

/** Retry with exponential backoff until max_attempts is reached, then mark the job failed. */
export async function failJob(
  admin: AppSupabaseClient,
  job: JobRow,
  message: string,
): Promise<"retry" | "failed"> {
  const exhausted = job.attempts >= job.max_attempts;
  const backoffSeconds = Math.min(600, 30 * 2 ** Math.max(0, job.attempts - 1));
  const { error } = await admin
    .from("jobs")
    .update(
      exhausted
        ? {
            status: "failed",
            finished_at: new Date().toISOString(),
            locked_at: null,
            last_error: message.slice(0, 2000),
          }
        : {
            status: "queued",
            locked_at: null,
            last_error: message.slice(0, 2000),
            run_at: new Date(Date.now() + backoffSeconds * 1000).toISOString(),
          },
    )
    .eq("id", job.id);
  if (error) throw new Error(`Could not record failure of job ${job.id}: ${error.message}`);
  return exhausted ? "failed" : "retry";
}

export async function countPendingJobs(admin: AppSupabaseClient): Promise<number> {
  const { count, error } = await admin
    .from("jobs")
    .select("id", { count: "exact", head: true })
    .in("status", ["queued", "running"]);
  if (error) throw new Error(`Could not count jobs: ${error.message}`);
  return count ?? 0;
}

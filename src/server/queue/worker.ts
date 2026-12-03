import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import { errorMessage } from "@/lib/utils";
import { JOB_HANDLERS } from "@/server/research/pipeline";
import { logRunEvent } from "@/server/research/runs";
import { claimNextJob, completeJob, countPendingJobs, failJob, type JobRow, type JobType } from "./queue";

export type WorkerResult = { processed: number; failed: number; remaining: number };

async function loadRun(admin: AppSupabaseClient, job: JobRow) {
  if (!job.run_id) return null;
  const { data: run, error } = await admin
    .from("research_runs")
    .select("id, user_id, trigger, status, started_at")
    .eq("id", job.run_id)
    .maybeSingle();
  if (error) throw new Error(`Could not load run: ${error.message}`);
  if (!run) return null;
  let startedAt = run.started_at;
  if (!startedAt) {
    startedAt = new Date().toISOString();
    await admin
      .from("research_runs")
      .update({ status: "running", started_at: startedAt })
      .eq("id", run.id)
      .is("started_at", null);
  }
  return { id: run.id, userId: run.user_id, trigger: run.trigger, startedAt };
}

/**
 * Drain the queue until it is empty or the time budget is used up. Safe to run from several
 * invocations at once: each job is claimed atomically, and a crashed job is retried after its lock expires.
 */
export async function processJobs(options: { budgetMs: number }): Promise<WorkerResult> {
  const admin = createAdminClient();
  const deadline = Date.now() + options.budgetMs;
  let processed = 0;
  let failed = 0;

  while (Date.now() < deadline) {
    const job = await claimNextJob(admin);
    if (!job) break;
    try {
      const handler = JOB_HANDLERS[job.type as JobType];
      if (!handler) throw new Error(`Unknown job type "${job.type}"`);
      const run = await loadRun(admin, job);
      if (!run) throw new Error("The research run for this job no longer exists");
      const result = await handler(admin, job, run);
      await completeJob(admin, job.id, result);
      processed += 1;
    } catch (error) {
      const message = errorMessage(error);
      const outcome = await failJob(admin, job, message);
      if (outcome === "failed") {
        failed += 1;
        if (job.run_id)
          await logRunEvent(
            admin,
            job.run_id,
            "error",
            `Step "${job.type}" failed after ${job.attempts} attempts: ${message}`,
          );
      }
    }
  }
  return { processed, failed, remaining: await countPendingJobs(admin) };
}

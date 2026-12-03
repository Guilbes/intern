import "server-only";
import { env } from "@/lib/env";
import { processJobs, type WorkerResult } from "./worker";

/** Stay comfortably inside the 60 s function limit used by the routes that call this. */
export const WORKER_BUDGET_MS = 40_000;

/**
 * Ask the app to start another worker invocation. The request is deliberately not awaited to completion:
 * the new invocation keeps running after this one stops listening.
 */
async function requestContinuation(): Promise<void> {
  const e = env();
  try {
    await fetch(new URL("/api/cron/process-jobs", e.NEXT_PUBLIC_APP_URL), {
      method: "POST",
      headers: { authorization: `Bearer ${e.CRON_SECRET}` },
      signal: AbortSignal.timeout(1500),
    });
  } catch {
    // A timeout is the expected outcome. If the hand-off truly failed, the scheduled worker picks the queue up.
  }
}

/**
 * Process queued jobs for one time budget and, if work remains, hand off to a fresh invocation.
 * A hand-off only happens after real progress, so a queue that is merely waiting on retry
 * back-off cannot cause a tight loop; the scheduled worker resumes it later.
 */
export async function driveQueue(budgetMs: number = WORKER_BUDGET_MS): Promise<WorkerResult> {
  const result = await processJobs({ budgetMs });
  if (result.processed > 0 && result.remaining > 0) await requestContinuation();
  return result;
}

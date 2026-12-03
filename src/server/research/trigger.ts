import "server-only";
import type { InternshipCategory } from "@/lib/domain/enums";
import { createAdminClient } from "@/lib/supabase/admin";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import { UserError } from "@/server/action";
import { isWithinRateLimit } from "@/server/rate-limit";
import { createResearchRun } from "./pipeline";

const OPEN_STATUSES = ["queued", "running"] as const;

/** Start a research run for a signed-in user, unless one of theirs is already in progress. */
export async function startManualRun(
  userId: string,
  categories: InternshipCategory[],
): Promise<{ runId: string; alreadyRunning: boolean }> {
  const admin = createAdminClient();
  const { data: open, error } = await admin
    .from("research_runs")
    .select("id")
    .eq("user_id", userId)
    .in("status", [...OPEN_STATUSES])
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`Could not check for running research: ${error.message}`);
  if (open) return { runId: open.id, alreadyRunning: true };
  if (!(await isWithinRateLimit(`research-run:${userId}`, 4, 3600))) {
    throw new UserError(
      "You can start up to 4 research runs per hour. The weekly run still happens automatically.",
      429,
    );
  }
  return {
    runId: await createResearchRun(admin, { userId, trigger: "manual", categories }),
    alreadyRunning: false,
  };
}

/** Start the weekly, system-wide run unless a scheduled run is still in progress. */
export async function startScheduledRun(): Promise<{ runId: string; alreadyRunning: boolean }> {
  const admin = createAdminClient();
  const { data: open, error } = await admin
    .from("research_runs")
    .select("id")
    .eq("trigger", "scheduled")
    .in("status", [...OPEN_STATUSES])
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`Could not check for running research: ${error.message}`);
  if (open) return { runId: open.id, alreadyRunning: true };
  return {
    runId: await createResearchRun(admin, { userId: null, trigger: "scheduled" }),
    alreadyRunning: false,
  };
}

export type RunProgress = {
  run: {
    id: string;
    status: string;
    trigger: string;
    createdAt: string;
    startedAt: string | null;
    finishedAt: string | null;
    error: string | null;
    stats: Record<string, number>;
  };
  jobs: { total: number; done: number; failed: number };
  events: Array<{ id: number; level: string; message: string; createdAt: string }>;
};

/**
 * Progress of a run the caller is allowed to see. Visibility is decided by RLS on the caller's own client;
 * only the job counts (a service-only table) are read with the service client afterwards.
 */
export async function getRunProgress(client: AppSupabaseClient, runId: string): Promise<RunProgress | null> {
  const { data: run, error } = await client.from("research_runs").select("*").eq("id", runId).maybeSingle();
  if (error) throw new Error(`Could not load the research run: ${error.message}`);
  if (!run) return null;
  const [events, jobs] = await Promise.all([
    client
      .from("research_run_events")
      .select("id, level, message, created_at")
      .eq("run_id", runId)
      .order("id", { ascending: false })
      .limit(60),
    createAdminClient().from("jobs").select("status").eq("run_id", runId),
  ]);
  if (events.error) throw new Error(`Could not load run activity: ${events.error.message}`);
  if (jobs.error) throw new Error(`Could not load run progress: ${jobs.error.message}`);
  const stats: Record<string, number> = {};
  if (run.stats && typeof run.stats === "object" && !Array.isArray(run.stats)) {
    for (const [key, value] of Object.entries(run.stats)) if (typeof value === "number") stats[key] = value;
  }
  return {
    run: {
      id: run.id,
      status: run.status,
      trigger: run.trigger,
      createdAt: run.created_at,
      startedAt: run.started_at,
      finishedAt: run.finished_at,
      error: run.error,
      stats,
    },
    jobs: {
      total: jobs.data.length,
      done: jobs.data.filter((job) => job.status === "succeeded" || job.status === "failed").length,
      failed: jobs.data.filter((job) => job.status === "failed").length,
    },
    events: events.data
      .reverse()
      .map((event) => ({
        id: event.id,
        level: event.level,
        message: event.message,
        createdAt: event.created_at,
      })),
  };
}

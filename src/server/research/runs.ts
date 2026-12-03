import "server-only";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/supabase/database.types";

export async function logRunEvent(
  admin: AppSupabaseClient,
  runId: string,
  level: "info" | "warn" | "error",
  message: string,
  data?: Json,
): Promise<void> {
  // Logging must never break the pipeline, so failures here are swallowed after being reported.
  const { error } = await admin
    .from("research_run_events")
    .insert({ run_id: runId, level, message: message.slice(0, 1000), data: data ?? null });
  if (error) console.error("research run log failed", error.message);
}

/** Numeric counters reported by jobs and summed into the run's stats when it finishes. */
export type RunStats = Record<string, number>;

export function addStats(target: RunStats, source: RunStats | null | undefined): RunStats {
  if (!source) return target;
  for (const [key, value] of Object.entries(source)) {
    if (typeof value === "number" && Number.isFinite(value)) target[key] = (target[key] ?? 0) + value;
  }
  return target;
}

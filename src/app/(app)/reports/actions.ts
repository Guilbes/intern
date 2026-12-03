"use server";

import { revalidatePath } from "next/cache";
import { weekStart } from "@/lib/dates";
import type { ActionResult } from "@/lib/result";
import { createAdminClient } from "@/lib/supabase/admin";
import { runAction } from "@/server/action";
import { buildWeeklyReport, saveWeeklyReport } from "@/server/reports/build";

/**
 * Build this week's report now from the data already stored. It replaces any report already saved for
 * the same week. The report is read through the user's own session; only the save uses elevated access,
 * because users cannot write report rows directly.
 */
export async function generateReportNow(): Promise<ActionResult<{ id: string }>> {
  return runAction(
    "report-generate",
    async ({ supabase, user }) => {
      const now = new Date();
      const report = await buildWeeklyReport(supabase, user.id, weekStart(now), now);
      const id = await saveWeeklyReport(createAdminClient(), user.id, report, null);
      revalidatePath("/reports");
      revalidatePath("/dashboard");
      return { id };
    },
    { limit: 6, windowSeconds: 3600 },
  );
}

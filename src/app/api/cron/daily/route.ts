import { NextResponse } from "next/server";
import { isAuthorizedCron } from "@/server/cron";
import { runDailyMaintenance } from "@/server/maintenance/daily";
import { driveQueue } from "@/server/queue/drive";

export const maxDuration = 60;

/** Daily: expire listings past their deadline, send deadline reminders, clean up, and resume any stalled queue. */
export async function GET(request: Request) {
  if (!isAuthorizedCron(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const maintenance = await runDailyMaintenance();
    const worker = await driveQueue(20_000);
    return NextResponse.json({ maintenance, worker });
  } catch (error) {
    console.error("daily maintenance failed:", error);
    return NextResponse.json({ error: "Daily maintenance failed" }, { status: 500 });
  }
}

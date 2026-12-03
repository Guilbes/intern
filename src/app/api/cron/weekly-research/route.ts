import { NextResponse } from "next/server";
import { isAuthorizedCron } from "@/server/cron";
import { driveQueue } from "@/server/queue/drive";
import { startScheduledRun } from "@/server/research/trigger";

export const maxDuration = 60;

/** Weekly research: discover, re-verify, expire, re-match, write reports and notify every opted-in user. */
export async function GET(request: Request) {
  if (!isAuthorizedCron(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const run = await startScheduledRun();
    const worker = await driveQueue();
    return NextResponse.json({ ...run, worker });
  } catch (error) {
    console.error("weekly research failed to start:", error);
    return NextResponse.json({ error: "Weekly research failed to start" }, { status: 500 });
  }
}

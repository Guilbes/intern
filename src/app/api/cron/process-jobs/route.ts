import { NextResponse } from "next/server";
import { isAuthorizedCron } from "@/server/cron";
import { driveQueue } from "@/server/queue/drive";

export const maxDuration = 60;

/** Queue worker. Called on a schedule and by the app itself to continue long research runs. */
async function handle(request: Request) {
  if (!isAuthorizedCron(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    return NextResponse.json(await driveQueue());
  } catch (error) {
    console.error("queue worker failed:", error);
    return NextResponse.json({ error: "Worker failed" }, { status: 500 });
  }
}

export const GET = handle;
export const POST = handle;

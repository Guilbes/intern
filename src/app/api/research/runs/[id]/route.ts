import { after, NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/server/auth";
import { driveQueue } from "@/server/queue/drive";
import { isWithinRateLimit } from "@/server/rate-limit";
import { getRunProgress } from "@/server/research/trigger";

export const maxDuration = 60;

/** Progress of one research run. While the run is open, polling also nudges the worker so it cannot stall. */
export async function GET(_request: Request, context: RouteContext<"/api/research/runs/[id]">) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const id = z.uuid().safeParse((await context.params).id);
  if (!id.success) return NextResponse.json({ error: "Not found." }, { status: 404 });
  try {
    const progress = await getRunProgress(session.supabase, id.data);
    if (!progress) return NextResponse.json({ error: "Not found." }, { status: 404 });
    const open = progress.run.status === "queued" || progress.run.status === "running";
    if (open && (await isWithinRateLimit(`research-kick:${id.data}`, 1, 20))) {
      after(() => driveQueue().catch((error) => console.error("research worker failed:", error)));
    }
    return NextResponse.json(progress, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    console.error("could not load research run:", error);
    return NextResponse.json({ error: "Progress could not be loaded." }, { status: 500 });
  }
}

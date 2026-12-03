import { after, NextResponse } from "next/server";
import { z } from "zod";
import { INTERNSHIP_CATEGORIES } from "@/lib/domain/enums";
import { UserError } from "@/server/action";
import { getSession } from "@/server/auth";
import { driveQueue } from "@/server/queue/drive";
import { startManualRun } from "@/server/research/trigger";

export const maxDuration = 60;

const bodySchema = z.object({
  categories: z.array(z.enum(INTERNSHIP_CATEGORIES)).max(INTERNSHIP_CATEGORIES.length).default([]),
});

/** Start a research run now. The work happens in the background queue; poll the run for progress. */
export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Sign in to start research." }, { status: 401 });
  const parsed = bodySchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success)
    return NextResponse.json({ error: "Choose valid internship categories." }, { status: 400 });
  try {
    const result = await startManualRun(session.user.id, parsed.data.categories);
    after(() => driveQueue().catch((error) => console.error("research worker failed:", error)));
    return NextResponse.json(result, { status: result.alreadyRunning ? 200 : 202 });
  } catch (error) {
    if (error instanceof UserError)
      return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("could not start research:", error);
    return NextResponse.json({ error: "Research could not be started. Please try again." }, { status: 500 });
  }
}

import { NextResponse } from "next/server";
import { z } from "zod";
import { UserError } from "@/server/action";
import { isAiConfigured } from "@/server/ai/client";
import { DRAFT_KINDS, generateDraft } from "@/server/ai/drafts";
import { getSession } from "@/server/auth";
import { isWithinRateLimit } from "@/server/rate-limit";

export const maxDuration = 60;

const bodySchema = z.object({ applicationId: z.uuid(), kind: z.enum(DRAFT_KINDS) });

/** Draft a cover letter, interview questions or a follow-up email. Returns text only; nothing is sent anywhere. */
export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  if (!isAiConfigured()) {
    return NextResponse.json(
      { error: "AI drafting is not available because no OpenAI API key is configured on the server." },
      { status: 503 },
    );
  }
  if (!(await isWithinRateLimit(`ai-draft:${session.user.id}`, 20, 3600))) {
    return NextResponse.json(
      { error: "You have reached the hourly limit for AI drafts. Try again later." },
      { status: 429 },
    );
  }
  try {
    const text = await generateDraft(
      session.supabase,
      session.user.id,
      parsed.data.applicationId,
      parsed.data.kind,
    );
    return NextResponse.json({ text });
  } catch (error) {
    if (error instanceof UserError)
      return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("AI draft failed:", error);
    return NextResponse.json(
      { error: "The draft could not be generated. Please try again." },
      { status: 502 },
    );
  }
}

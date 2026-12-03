import { NextResponse } from "next/server";
import { z } from "zod";
import { isAiConfigured } from "@/server/ai/client";
import { answerPreset, PRESET_KEYS, PRESET_QUESTIONS } from "@/server/assistant/answers";
import {
  buildMessages,
  loadHistory,
  MAX_QUESTION_LENGTH,
  saveExchange,
  streamChat,
} from "@/server/assistant/chat";
import { buildAssistantContext } from "@/server/assistant/context";
import { getSession } from "@/server/auth";
import { isWithinRateLimit } from "@/server/rate-limit";

export const maxDuration = 60;

const bodySchema = z
  .object({
    message: z.string().trim().min(1).max(MAX_QUESTION_LENGTH).optional(),
    preset: z.enum(PRESET_KEYS).optional(),
    listingId: z.uuid().nullable().optional(),
  })
  .refine(
    (body) => Boolean(body.message) !== Boolean(body.preset),
    "Send either a message or a preset question.",
  );

const text = (body: string, status = 200) =>
  new Response(body, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });

/**
 * Answer a question from the user's stored data. Built-in questions are answered without an AI model
 * when none is configured; free-form questions need one. The reply is streamed as plain text.
 */
export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json({ error: "Enter a question of up to 2000 characters." }, { status: 400 });
  const { message, preset, listingId } = parsed.data;
  const aiConfigured = isAiConfigured();
  if (message && !aiConfigured) {
    return NextResponse.json(
      {
        error:
          "Free-form questions need an OpenAI API key, which is not configured on the server. The built-in questions still work.",
      },
      { status: 503 },
    );
  }
  if (!(await isWithinRateLimit(`assistant:${session.user.id}`, 30, 3600))) {
    return NextResponse.json(
      { error: "You have reached the hourly limit for assistant questions. Try again later." },
      { status: 429 },
    );
  }

  const { supabase, user } = session;
  let context;
  try {
    context = await buildAssistantContext(supabase, user.id, listingId ?? null);
  } catch (error) {
    console.error("Assistant context failed:", error);
    return NextResponse.json({ error: "Your data could not be loaded. Please try again." }, { status: 500 });
  }
  const question =
    message ??
    PRESET_QUESTIONS[preset!] +
      (context.focus && (preset === "match_score" || preset === "improve_resume")
        ? ` (${context.focus.title} at ${context.focus.company})`
        : "");

  if (!aiConfigured) {
    const answer = answerPreset(preset!, context);
    await saveExchange(supabase, user.id, question, answer);
    return text(answer);
  }

  const history = await loadHistory(supabase, user.id);
  const messages = buildMessages(context, history, question);
  const encoder = new TextEncoder();
  let answer = "";
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        for await (const chunk of streamChat(messages, 3000)) {
          answer += chunk;
          controller.enqueue(encoder.encode(chunk));
        }
      } catch (error) {
        console.error("Assistant stream failed:", error);
        const notice = answer
          ? "\n\n(The answer was cut off by an error.)"
          : "The AI service could not answer right now. Please try again.";
        answer += notice;
        controller.enqueue(encoder.encode(notice));
      } finally {
        try {
          await saveExchange(supabase, user.id, question, answer);
        } catch (error) {
          console.error("Assistant save failed:", error);
        }
        controller.close();
      }
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Accel-Buffering": "no",
    },
  });
}

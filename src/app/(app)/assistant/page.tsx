import type { Metadata } from "next";
import { z } from "zod";
import { AssistantChat, type ChatMessage } from "@/components/assistant/assistant-chat";
import { PageHeader } from "@/components/shared/page-header";
import { isAiConfigured } from "@/server/ai/client";
import { PRESET_KEYS, PRESET_QUESTIONS } from "@/server/assistant/answers";
import { requireSession } from "@/server/auth";

export const metadata: Metadata = { title: "Career Assistant" };

export default async function AssistantPage({ searchParams }: PageProps<"/assistant">) {
  const { supabase, user } = await requireSession();
  const listingParam = (await searchParams).listing;
  const listingId = z.uuid().safeParse(Array.isArray(listingParam) ? listingParam[0] : listingParam);

  const [messagesResult, focusResult] = await Promise.all([
    supabase
      .from("assistant_messages")
      .select("id, role, content")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(60),
    listingId.success
      ? supabase
          .from("internship_listings")
          .select("id, title, company_name")
          .eq("id", listingId.data)
          .maybeSingle()
      : null,
  ]);
  if (messagesResult.error)
    throw new Error(`Could not load the conversation: ${messagesResult.error.message}`);
  const messages: ChatMessage[] = (messagesResult.data ?? []).reverse().map((row) => ({
    id: row.id,
    role: row.role === "assistant" ? "assistant" : "user",
    content: row.content,
  }));
  const focus = focusResult?.data
    ? { id: focusResult.data.id, title: focusResult.data.title, company: focusResult.data.company_name }
    : null;

  return (
    <>
      <PageHeader
        title="Career Assistant"
        description="Answers are built from your stored resume, match scores, verification results, hiring evidence and roadmap. Nothing is made up to fill a gap."
      />
      <AssistantChat
        key={focus?.id ?? "general"}
        initialMessages={messages}
        aiConfigured={isAiConfigured()}
        focus={focus}
        presets={PRESET_KEYS.map((key) => ({
          key,
          question: PRESET_QUESTIONS[key],
          needsListing: key === "match_score" || key === "improve_resume",
        }))}
      />
    </>
  );
}

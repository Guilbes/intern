"use client";

import { Bot, SendHorizontal, Trash2, User, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { clearConversation } from "@/app/(app)/assistant/actions";
import { ConfirmButton } from "@/components/shared/confirm-button";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { MessageText } from "./message-text";

export type ChatMessage = { id: string; role: "user" | "assistant"; content: string };
export type Preset = { key: string; question: string; needsListing: boolean };
export type Focus = { id: string; title: string; company: string };

export function AssistantChat({
  initialMessages,
  presets,
  aiConfigured,
  focus,
}: {
  initialMessages: ChatMessage[];
  presets: Preset[];
  aiConfigured: boolean;
  focus: Focus | null;
}) {
  const [messages, setMessages] = useState(initialMessages);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const router = useRouter();

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [messages]);

  async function ask(body: { message: string } | { preset: string }, shown: string) {
    if (busy) return;
    setBusy(true);
    setError(null);
    const stamp = Date.now();
    const answerId = `pending-answer-${stamp}`;
    setMessages((current) => [
      ...current,
      { id: `pending-question-${stamp}`, role: "user", content: shown },
      { id: answerId, role: "assistant", content: "" },
    ]);
    const fail = (message: string) => {
      setMessages((current) =>
        current.filter((item) => item.id !== answerId && item.id !== `pending-question-${stamp}`),
      );
      setError(message);
    };
    try {
      const response = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, listingId: focus?.id ?? null }),
      });
      if (!response.ok || !response.body) {
        const payload = (await response.json().catch(() => null)) as { error?: string } | null;
        fail(payload?.error ?? "The assistant could not answer. Please try again.");
        return;
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let answer = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        answer += decoder.decode(value, { stream: true });
        const snapshot = answer;
        setMessages((current) =>
          current.map((item) => (item.id === answerId ? { ...item, content: snapshot } : item)),
        );
      }
      if (answer.trim() === "") fail("The assistant returned an empty answer. Please try again.");
    } catch {
      fail("The request did not go through. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {focus ? (
        <div className="border-border bg-info-surface flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-[13px]">
          <span>
            Asking about{" "}
            <Link href={`/internships/${focus.id}`} className="font-medium hover:underline">
              {focus.title} at {focus.company}
            </Link>
          </span>
          <Button asChild size="sm" variant="ghost">
            <Link href="/assistant">
              <X aria-hidden /> Stop focusing on this internship
            </Link>
          </Button>
        </div>
      ) : null}

      <div className="border-border bg-surface rounded-lg border">
        <div
          className="flex max-h-[60vh] min-h-48 flex-col gap-4 overflow-y-auto p-4"
          role="log"
          aria-live="polite"
          aria-label="Conversation"
        >
          {messages.length === 0 ? (
            <p className="text-muted-foreground m-auto max-w-md text-center text-[13px]">
              Ask about your matches, skill gaps, verification results or what to do next. Answers come only
              from data stored in your account. If something has not been collected, the assistant says so.
            </p>
          ) : (
            messages.map((message) => (
              <div
                key={message.id}
                className={cn("flex gap-3", message.role === "user" && "flex-row-reverse")}
              >
                <div className="border-border bg-muted text-muted-foreground mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border">
                  {message.role === "user" ? (
                    <User className="size-3.5" aria-hidden />
                  ) : (
                    <Bot className="size-3.5" aria-hidden />
                  )}
                  <span className="sr-only">{message.role === "user" ? "You" : "Assistant"}</span>
                </div>
                <div
                  className={cn(
                    "max-w-[85%] min-w-0 rounded-lg px-3 py-2",
                    message.role === "user" ? "bg-muted" : "border-border border",
                  )}
                >
                  {message.content ? (
                    <MessageText text={message.content} />
                  ) : (
                    <p className="text-muted-foreground text-[13px]">Reading your data…</p>
                  )}
                </div>
              </div>
            ))
          )}
          <div ref={end} />
        </div>

        <div className="border-border border-t p-3">
          <p className="text-muted-foreground mb-2 text-xs font-medium">
            Built-in questions{aiConfigured ? "" : " (answered directly from your data)"}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {presets.map((preset) => (
              <Button
                key={preset.key}
                size="sm"
                disabled={busy}
                onClick={() => void ask({ preset: preset.key }, preset.question)}
              >
                {preset.question}
              </Button>
            ))}
          </div>
          {error ? (
            <p role="alert" className="text-critical mt-3 text-[13px]">
              {error}
            </p>
          ) : null}
          {aiConfigured ? (
            <form
              className="mt-3 flex items-end gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                const question = input.trim();
                if (!question) return;
                setInput("");
                void ask({ message: question }, question);
              }}
            >
              <Textarea
                aria-label="Your question"
                rows={2}
                maxLength={2000}
                placeholder="Ask a question about your internships, resume or skills"
                value={input}
                onChange={(event) => setInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    event.currentTarget.form?.requestSubmit();
                  }
                }}
              />
              <Button type="submit" variant="primary" disabled={busy || input.trim() === ""}>
                <SendHorizontal aria-hidden /> {busy ? "Answering…" : "Ask"}
              </Button>
            </form>
          ) : (
            <p className="text-muted-foreground mt-3 text-[13px]">
              Free-form questions are unavailable because no OpenAI API key is configured on the server. The
              built-in questions above work without it and are computed directly from your stored data.
            </p>
          )}
        </div>
      </div>

      <div className="text-muted-foreground flex flex-wrap items-center justify-between gap-2 text-xs">
        <p>
          The assistant cannot submit applications, contact employers or change your resume. Scores it quotes
          are not predictions of being hired.
        </p>
        {messages.length > 0 ? (
          <ConfirmButton
            action={async () => {
              const result = await clearConversation();
              if (result.ok) {
                setMessages([]);
                router.refresh();
              }
              return result;
            }}
            title="Clear this conversation?"
            description="All questions and answers are permanently deleted. Your resume, matches and other data are not affected."
            confirmLabel="Clear conversation"
            success="Conversation cleared."
          >
            <Trash2 aria-hidden /> Clear conversation
          </ConfirmButton>
        ) : null}
      </div>
    </div>
  );
}

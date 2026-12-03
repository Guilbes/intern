"use client";

import { Copy, Sparkles } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";

const KINDS = [
  { kind: "cover_letter", label: "Cover letter" },
  { kind: "interview_questions", label: "Likely interview questions" },
  { kind: "follow_up_email", label: "Follow-up email" },
] as const;
type Kind = (typeof KINDS)[number]["kind"];

/**
 * Drafts application material from the user's stored resume and the posting. The output is editable text
 * with a copy button: there is deliberately no way to send it from here.
 */
export function DraftPanel({
  applicationId,
  aiConfigured,
  hasResume,
}: {
  applicationId: string;
  aiConfigured: boolean;
  hasResume: boolean;
}) {
  const [pending, setPending] = useState<Kind | null>(null);
  const [draft, setDraft] = useState<{ kind: Kind; text: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!aiConfigured) {
    return (
      <p className="text-muted-foreground text-[13px]">
        AI drafting is unavailable because no OpenAI API key is configured on the server. Everything else in
        the tracker works without it.
      </p>
    );
  }
  if (!hasResume) {
    return (
      <p className="text-muted-foreground text-[13px]">
        Upload a resume in the Resume Center first. Drafts are written from your resume so they only say
        things that are true about you.
      </p>
    );
  }

  async function generate(kind: Kind) {
    setPending(kind);
    setError(null);
    try {
      const response = await fetch("/api/ai/draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ applicationId, kind }),
      });
      const body = (await response.json().catch(() => null)) as { text?: string; error?: string } | null;
      if (!response.ok || !body?.text)
        setError(body?.error ?? "The draft could not be generated. Please try again.");
      else setDraft({ kind, text: body.text });
    } catch {
      setError("The request did not go through. Check your connection and try again.");
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        {KINDS.map(({ kind, label }) => (
          <Button key={kind} size="sm" disabled={pending !== null} onClick={() => void generate(kind)}>
            <Sparkles aria-hidden /> {pending === kind ? "Drafting…" : label}
          </Button>
        ))}
      </div>
      {error ? (
        <p role="alert" className="text-critical text-[13px]">
          {error}
        </p>
      ) : null}
      {draft ? (
        <div className="flex flex-col gap-2">
          <Textarea
            aria-label={`${KINDS.find((item) => item.kind === draft.kind)?.label} draft`}
            rows={14}
            value={draft.text}
            onChange={(event) => setDraft({ kind: draft.kind, text: event.target.value })}
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-muted-foreground text-xs">
              AI-written draft based on your stored resume and the posting. Check every statement before using
              it. It is not saved and is never sent anywhere.
            </p>
            <Button
              size="sm"
              onClick={() => {
                navigator.clipboard.writeText(draft.text).then(
                  () => toast.success("Copied to clipboard."),
                  () => toast.error("Could not copy. Select the text and copy it manually."),
                );
              }}
            >
              <Copy aria-hidden /> Copy
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

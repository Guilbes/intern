"use client";

import { CircleAlert, CircleCheck, LoaderCircle, Play } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Meter } from "@/components/ui/misc";
import {
  CATEGORY_LABELS,
  INTERNSHIP_CATEGORIES,
  type InternshipCategory,
  type Tone,
} from "@/lib/domain/enums";
import type { RunProgress } from "@/server/research/trigger";

const POLL_MS = 3000;

const STATUS: Record<string, { label: string; tone: Tone }> = {
  queued: { label: "Queued", tone: "neutral" },
  running: { label: "Running", tone: "info" },
  succeeded: { label: "Finished", tone: "good" },
  partial: { label: "Finished with errors", tone: "warning" },
  failed: { label: "Failed", tone: "critical" },
};

const timeFormat = new Intl.DateTimeFormat("en-US", {
  hour: "numeric",
  minute: "2-digit",
  second: "2-digit",
});

export function ResearchConsole({
  initialRunId,
  defaultCategories,
}: {
  initialRunId: string | null;
  defaultCategories: InternshipCategory[];
}) {
  const router = useRouter();
  const [runId, setRunId] = useState(initialRunId);
  const [progress, setProgress] = useState<RunProgress | null>(null);
  const [selected, setSelected] = useState<Set<InternshipCategory>>(() => new Set(defaultCategories));
  const [starting, setStarting] = useState(false);
  const [pollError, setPollError] = useState<string | null>(null);
  const wasOpen = useRef(false);

  const isOpen = progress ? progress.run.status === "queued" || progress.run.status === "running" : false;

  const poll = useCallback(
    async (id: string, signal: AbortSignal) => {
      try {
        const response = await fetch(`/api/research/runs/${id}`, { signal, cache: "no-store" });
        if (!response.ok) throw new Error(String(response.status));
        const data = (await response.json()) as RunProgress;
        setProgress(data);
        setPollError(null);
        const open = data.run.status === "queued" || data.run.status === "running";
        if (wasOpen.current && !open) {
          toast.success("Research finished. Results are updated.");
          router.refresh();
        }
        wasOpen.current = open;
        return open;
      } catch {
        if (signal.aborted) return false;
        setPollError("Progress could not be loaded. Retrying…");
        return true;
      }
    },
    [router],
  );

  useEffect(() => {
    if (!runId) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      const keepGoing = await poll(runId, controller.signal);
      if (keepGoing && !controller.signal.aborted) timer = setTimeout(tick, POLL_MS);
    };
    void tick();
    return () => {
      controller.abort();
      if (timer) clearTimeout(timer);
    };
  }, [runId, poll]);

  async function start() {
    setStarting(true);
    try {
      const response = await fetch("/api/research/runs", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ categories: [...selected] }),
      });
      const body = (await response.json().catch(() => null)) as {
        runId?: string;
        alreadyRunning?: boolean;
        error?: string;
      } | null;
      if (!response.ok || !body?.runId) {
        toast.error(body?.error ?? "Research could not be started.");
        return;
      }
      if (body.alreadyRunning) toast.info("A research run of yours is already in progress.");
      wasOpen.current = true;
      setProgress(null);
      setRunId(body.runId);
    } catch {
      toast.error("The request did not go through. Check your connection and try again.");
    } finally {
      setStarting(false);
    }
  }

  function toggle(category: InternshipCategory) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(category)) next.delete(category);
      else next.add(category);
      return next;
    });
  }

  const status = progress
    ? (STATUS[progress.run.status] ?? { label: progress.run.status, tone: "neutral" as Tone })
    : null;
  const stats = progress?.run.stats ?? {};

  return (
    <div className="flex flex-col gap-5">
      <fieldset disabled={starting || isOpen}>
        <legend className="text-[13px] font-medium">Categories to research</legend>
        <p className="text-muted-foreground text-xs">
          Official company feeds are always checked for every category. The selection narrows web and USAJOBS
          searches.
        </p>
        <div className="mt-2 grid gap-x-4 gap-y-1.5 sm:grid-cols-2 lg:grid-cols-3">
          {INTERNSHIP_CATEGORIES.map((category) => (
            <label key={category} className="flex items-center gap-2 text-[13px]">
              <input
                type="checkbox"
                checked={selected.has(category)}
                onChange={() => toggle(category)}
                className="size-4 accent-[var(--primary)]"
              />
              {CATEGORY_LABELS[category]}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="primary" onClick={start} disabled={starting || isOpen || selected.size === 0}>
          {starting || isOpen ? <LoaderCircle className="animate-spin" aria-hidden /> : <Play aria-hidden />}
          {isOpen ? "Research in progress" : "Start research now"}
        </Button>
        {selected.size === 0 ? (
          <span className="text-muted-foreground text-xs">Select at least one category.</span>
        ) : null}
      </div>

      {runId ? (
        <div className="border-border rounded-md border" aria-live="polite">
          <div className="border-border flex flex-wrap items-center justify-between gap-3 border-b px-3 py-2.5">
            <div className="flex items-center gap-2 text-[13px] font-medium">
              {status ? (
                <Badge tone={status.tone}>
                  {isOpen ? (
                    <LoaderCircle className="animate-spin" aria-hidden />
                  ) : progress?.run.status === "succeeded" ? (
                    <CircleCheck aria-hidden />
                  ) : (
                    <CircleAlert aria-hidden />
                  )}
                  {status.label}
                </Badge>
              ) : (
                <Badge>Loading…</Badge>
              )}
              {progress ? (
                <span className="text-muted-foreground">
                  {progress.run.trigger === "scheduled" ? "Weekly run" : "Manual run"}
                </span>
              ) : null}
            </div>
            {progress && progress.jobs.total > 0 ? (
              <div className="text-muted-foreground flex items-center gap-2 text-xs">
                <span className="tabular">
                  {progress.jobs.done} of {progress.jobs.total} steps
                </span>
                <Meter
                  value={progress.jobs.done}
                  max={progress.jobs.total}
                  label="Research progress"
                  className="w-28"
                />
              </div>
            ) : null}
          </div>
          {progress && !isOpen ? (
            <dl className="border-border grid grid-cols-2 gap-3 border-b px-3 py-3 text-[13px] sm:grid-cols-5">
              {(
                [
                  ["New listings", stats.newListings],
                  ["Verified", stats.verified],
                  ["Removed or closed", (stats.removedListings ?? 0) + (stats.closedListings ?? 0)],
                  ["Evidence items", stats.evidenceStored],
                  ["Matches calculated", stats.matchesComputed],
                ] as const
              ).map(([label, value]) => (
                <div key={label}>
                  <dt className="text-muted-foreground text-xs">{label}</dt>
                  <dd className="tabular text-lg font-semibold">{value ?? 0}</dd>
                </div>
              ))}
            </dl>
          ) : null}
          {progress?.run.error ? (
            <p className="border-border text-critical border-b px-3 py-2 text-xs">{progress.run.error}</p>
          ) : null}
          {pollError ? (
            <p className="border-border text-muted-foreground border-b px-3 py-2 text-xs">{pollError}</p>
          ) : null}
          <ol className="max-h-72 overflow-y-auto px-3 py-2 font-mono text-xs leading-relaxed">
            {progress?.events.length ? (
              progress.events.map((event) => (
                <li key={event.id} className="flex gap-3 py-0.5">
                  <time
                    className="tabular text-subtle-foreground shrink-0"
                    dateTime={event.createdAt}
                    suppressHydrationWarning
                  >
                    {timeFormat.format(new Date(event.createdAt))}
                  </time>
                  <span
                    className={
                      event.level === "error"
                        ? "text-critical"
                        : event.level === "warn"
                          ? "text-warning"
                          : undefined
                    }
                  >
                    {event.level !== "info" ? `${event.level.toUpperCase()}: ` : ""}
                    {event.message}
                  </span>
                </li>
              ))
            ) : (
              <li className="text-muted-foreground py-1">
                {progress ? "No activity recorded yet." : "Loading activity…"}
              </li>
            )}
          </ol>
        </div>
      ) : null}
    </div>
  );
}

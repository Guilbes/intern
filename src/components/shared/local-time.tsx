"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/** "UTC" on the server and during hydration, then the browser's own time zone. */
export function useTimeZone(): string {
  return useSyncExternalStore(
    subscribe,
    () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
    () => "UTC",
  );
}

/** The local calendar date (YYYY-MM-DD) of an instant in a time zone. */
export function localDateKey(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));
}

/** An instant shown in the reader's own time zone, with the zone named so it is never ambiguous. */
export function LocalDateTime({ iso, className }: { iso: string; className?: string }) {
  const timeZone = useTimeZone();
  const text = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(new Date(iso));
  return (
    <time dateTime={iso} className={className}>
      {text}
    </time>
  );
}

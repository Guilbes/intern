"use client";

import {
  Bell,
  ChevronLeft,
  ChevronRight,
  Flag,
  Send,
  StickyNote,
  Users,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useSyncExternalStore } from "react";
import { localDateKey, useTimeZone } from "@/components/shared/local-time";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type CalendarItemKind = "deadline" | "applied" | "interview" | "follow_up" | "note";
export type CalendarItem = {
  id: string;
  kind: CalendarItemKind;
  label: string;
  href: string;
  /** A calendar date (YYYY-MM-DD) for all-day items such as deadlines. */
  date?: string;
  /** An exact instant for scheduled items; shown on the reader's local day. */
  at?: string;
};

const KIND_META: Record<CalendarItemKind, { label: string; icon: LucideIcon }> = {
  deadline: { label: "Deadline", icon: Flag },
  applied: { label: "Applied", icon: Send },
  interview: { label: "Interview", icon: Users },
  follow_up: { label: "Follow-up", icon: Bell },
  note: { label: "Note", icon: StickyNote },
};
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const subscribe = () => () => {};

function shiftMonth(month: string, delta: number): string {
  const [year, index] = month.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(year, index - 1 + delta, 1)).toISOString().slice(0, 7);
}

export function CalendarMonth({ month, items }: { month: string; items: CalendarItem[] }) {
  const timeZone = useTimeZone();
  const todayKey = useSyncExternalStore(
    subscribe,
    () => localDateKey(new Date().toISOString(), Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"),
    () => null,
  );
  const [year, monthIndex] = month.split("-").map(Number) as [number, number];
  const first = new Date(Date.UTC(year, monthIndex - 1, 1));
  const daysInMonth = new Date(Date.UTC(year, monthIndex, 0)).getUTCDate();
  const title = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" }).format(
    first,
  );

  const byDay = new Map<string, (CalendarItem & { time: string | null })[]>();
  for (const item of items) {
    const key = item.date ?? (item.at ? localDateKey(item.at, timeZone) : null);
    if (!key || !key.startsWith(month)) continue;
    const time = item.at
      ? new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit" }).format(
          new Date(item.at),
        )
      : null;
    byDay.set(key, [...(byDay.get(key) ?? []), { ...item, time }]);
  }
  const cells: (number | null)[] = [
    ...Array.from({ length: first.getUTCDay() }, () => null),
    ...Array.from({ length: daysInMonth }, (_, index) => index + 1),
  ];
  while (cells.length % 7 !== 0) cells.push(null);
  const keyOf = (day: number) => `${month}-${String(day).padStart(2, "0")}`;
  const agenda = [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b));

  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-[15px] font-semibold">{title}</h2>
        <div className="flex items-center gap-1">
          <Button asChild size="icon" variant="ghost" aria-label="Previous month">
            <Link href={`/applications?view=calendar&month=${shiftMonth(month, -1)}`}>
              <ChevronLeft aria-hidden />
            </Link>
          </Button>
          <Button asChild size="sm" variant="ghost">
            <Link href="/applications?view=calendar">Today</Link>
          </Button>
          <Button asChild size="icon" variant="ghost" aria-label="Next month">
            <Link href={`/applications?view=calendar&month=${shiftMonth(month, 1)}`}>
              <ChevronRight aria-hidden />
            </Link>
          </Button>
        </div>
      </div>

      {/* The grid is a visual aid on wider screens; the agenda below carries the same items for every screen and for screen readers. */}
      <div className="border-border mt-3 hidden overflow-hidden rounded-md border md:block" aria-hidden>
        <div className="border-border bg-muted text-muted-foreground grid grid-cols-7 border-b text-xs font-medium">
          {WEEKDAYS.map((day) => (
            <div key={day} className="px-2 py-1.5">
              {day}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {cells.map((day, index) => {
            const dayItems = day ? (byDay.get(keyOf(day)) ?? []) : [];
            return (
              <div
                key={index}
                className={cn(
                  "border-border min-h-24 border-r border-b p-1.5 [&:nth-child(7n)]:border-r-0",
                  day === null && "bg-muted/40",
                )}
              >
                {day ? (
                  <>
                    <span
                      className={cn(
                        "tabular inline-flex size-5 items-center justify-center rounded-full text-xs",
                        keyOf(day) === todayKey
                          ? "bg-foreground text-background font-semibold"
                          : "text-muted-foreground",
                      )}
                    >
                      {day}
                    </span>
                    <ul className="mt-1 flex flex-col gap-0.5">
                      {dayItems.slice(0, 3).map((item) => {
                        const Icon = KIND_META[item.kind].icon;
                        return (
                          <li key={item.id}>
                            <Link
                              href={item.href}
                              tabIndex={-1}
                              title={`${KIND_META[item.kind].label}: ${item.label}`}
                              className="bg-neutral-surface hover:bg-muted flex items-center gap-1 rounded px-1 py-0.5 text-[11px] leading-tight"
                            >
                              <Icon className="text-muted-foreground size-3 shrink-0" />
                              <span className="truncate">{item.label}</span>
                            </Link>
                          </li>
                        );
                      })}
                      {dayItems.length > 3 ? (
                        <li className="text-muted-foreground px-1 text-[11px]">
                          +{dayItems.length - 3} more
                        </li>
                      ) : null}
                    </ul>
                  </>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>

      <h3 className="mt-5 text-[13px] font-medium">Agenda for {title}</h3>
      {agenda.length === 0 ? (
        <p className="text-muted-foreground mt-1 text-[13px]">
          Nothing is scheduled this month. Deadlines, application dates, interviews and follow-up reminders
          appear here.
        </p>
      ) : (
        <ul aria-label="Agenda" className="divide-border mt-2 divide-y">
          {agenda.map(([key, dayItems]) => (
            <li key={key} className="flex flex-col gap-1 py-2.5 sm:flex-row sm:gap-4">
              <span className="w-32 shrink-0 text-[13px] font-medium">
                {new Intl.DateTimeFormat("en-US", {
                  weekday: "short",
                  month: "short",
                  day: "numeric",
                  timeZone: "UTC",
                }).format(new Date(`${key}T00:00:00Z`))}
                {key === todayKey ? (
                  <span className="text-muted-foreground ml-1 text-xs font-normal">(today)</span>
                ) : null}
              </span>
              <ul className="flex min-w-0 flex-1 flex-col gap-1">
                {dayItems.map((item) => {
                  const Icon = KIND_META[item.kind].icon;
                  return (
                    <li key={item.id} className="flex items-center gap-2 text-[13px]">
                      <Icon className="text-muted-foreground size-3.5 shrink-0" aria-hidden />
                      <span className="text-muted-foreground">
                        {KIND_META[item.kind].label}
                        {item.time ? ` ${item.time}` : ""}
                      </span>
                      <Link href={item.href} className="truncate font-medium hover:underline">
                        {item.label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
        </ul>
      )}
      <p className="text-muted-foreground mt-3 text-xs">
        Times are shown in your browser&apos;s time zone ({timeZone}).
      </p>
    </div>
  );
}

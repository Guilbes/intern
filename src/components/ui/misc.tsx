import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function Skeleton({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("bg-muted animate-pulse rounded-md", className)} {...props} />;
}

export function Separator({ className, ...props }: ComponentProps<"hr">) {
  return <hr className={cn("border-border", className)} {...props} />;
}

/** Horizontal meter. The track is a lighter step of the fill colour so state reads across the whole bar. */
export function Meter({
  value,
  max = 100,
  tone = "series",
  label,
  className,
}: {
  value: number;
  max?: number;
  tone?: "series" | "good" | "warning" | "critical";
  label: string;
  className?: string;
}) {
  const ratio = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  const colors = {
    series: ["var(--series-1)", "var(--series-1-track)"],
    good: ["var(--status-good)", "var(--status-good-track)"],
    warning: ["var(--status-warning)", "var(--status-warning-track)"],
    critical: ["var(--status-critical)", "var(--status-critical-track)"],
  }[tone];
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.round(value)}
      className={cn("h-1.5 w-full overflow-hidden rounded-full", className)}
      style={{ background: colors[1] }}
    >
      <div className="h-full rounded-full" style={{ width: `${ratio * 100}%`, background: colors[0] }} />
    </div>
  );
}

export function Table({ className, ...props }: ComponentProps<"table">) {
  return (
    // "relative" keeps screen-reader-only labels inside cells from widening the page.
    <div className="relative w-full overflow-x-auto">
      <table className={cn("w-full border-collapse text-[13px]", className)} {...props} />
    </div>
  );
}

export function Th({ className, ...props }: ComponentProps<"th">) {
  return (
    <th
      scope="col"
      className={cn(
        "border-border text-muted-foreground border-b px-3 py-2 text-left text-xs font-medium whitespace-nowrap",
        className,
      )}
      {...props}
    />
  );
}

export function Td({ className, ...props }: ComponentProps<"td">) {
  return <td className={cn("border-border border-b px-3 py-2.5 align-top", className)} {...props} />;
}

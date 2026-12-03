import type { ComponentProps } from "react";
import type { Tone } from "@/lib/domain/enums";
import { cn } from "@/lib/utils";

const TONE_CLASSES: Record<Tone, string> = {
  good: "bg-good-surface text-good",
  info: "bg-info-surface text-info",
  warning: "bg-warning-surface text-warning",
  critical: "bg-critical-surface text-critical",
  neutral: "bg-neutral-surface text-muted-foreground",
};

export function Badge({ tone = "neutral", className, ...props }: ComponentProps<"span"> & { tone?: Tone }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium whitespace-nowrap [&_svg]:size-3",
        TONE_CLASSES[tone],
        className,
      )}
      {...props}
    />
  );
}

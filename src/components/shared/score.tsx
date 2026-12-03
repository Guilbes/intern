import { Meter } from "@/components/ui/misc";
import { cn } from "@/lib/utils";

function toneFor(score: number): "good" | "warning" | "critical" {
  return score >= 70 ? "good" : score >= 45 ? "warning" : "critical";
}

/** A 0–100 score as a number plus a small meter. */
export function ScoreMeter({
  score,
  label,
  className,
}: {
  score: number | null;
  label: string;
  className?: string;
}) {
  if (score === null) {
    return <span className={cn("text-subtle-foreground text-xs", className)}>Not scored</span>;
  }
  return (
    <div className={cn("flex min-w-20 items-center gap-2", className)}>
      <span className="tabular w-7 text-right font-mono text-xs font-medium">{score}</span>
      <Meter value={score} tone={toneFor(score)} label={`${label}: ${score} out of 100`} className="w-12" />
    </div>
  );
}

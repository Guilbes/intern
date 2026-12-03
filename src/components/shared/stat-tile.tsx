import Link from "next/link";
import type { ReactNode } from "react";

/** A single headline number with a label and a line of context. */
export function StatTile({ label, value, context, href }: { label: string; value: number | string; context?: ReactNode; href?: string }) {
  const body = (
    <>
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className="tabular mt-2 text-2xl font-semibold tracking-tight">{value}</p>
      {context ? <p className="mt-1 text-xs text-muted-foreground">{context}</p> : null}
    </>
  );
  const className = "block rounded-lg border border-border bg-surface p-4";
  return href ? (
    <Link href={href} className={`${className} transition-colors hover:border-border-strong`}>
      {body}
    </Link>
  ) : (
    <div className={className}>{body}</div>
  );
}

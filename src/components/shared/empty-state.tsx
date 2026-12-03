import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center px-6 py-10 text-center", className)}>
      <div className="border-border bg-muted text-muted-foreground flex size-9 items-center justify-center rounded-md border">
        <Icon className="size-4" aria-hidden />
      </div>
      <p className="mt-3 text-sm font-medium">{title}</p>
      <p className="text-muted-foreground mt-1 max-w-sm text-[13px]">{description}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

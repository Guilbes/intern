"use client";

import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import type { ActionResult } from "@/lib/result";
import { useAction } from "./use-action";

/** A button that asks for confirmation before running a destructive server action. */
export function ConfirmButton({
  action,
  title,
  description,
  confirmLabel,
  success,
  children,
  variant = "ghost",
  size = "sm",
  ariaLabel,
}: {
  action: () => Promise<ActionResult<unknown>>;
  title: string;
  description: string;
  confirmLabel: string;
  success?: string;
  children: ReactNode;
  variant?: "ghost" | "secondary" | "destructive";
  size?: "sm" | "md" | "icon";
  ariaLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const { pending, run } = useAction();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant={variant} size={size} aria-label={ariaLabel}>
          {children}
        </Button>
      </DialogTrigger>
      <DialogContent title={title} description={description} className="max-w-md">
        <div className="flex justify-end gap-2">
          <DialogClose asChild>
            <Button>Cancel</Button>
          </DialogClose>
          <Button
            variant="destructive"
            disabled={pending}
            onClick={() => run(action, { success, onSuccess: () => setOpen(false) })}
          >
            {confirmLabel}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

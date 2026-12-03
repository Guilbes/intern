"use client";

import { useCallback, useTransition } from "react";
import { toast } from "sonner";
import type { ActionResult } from "@/lib/result";

/** Run a server action from a button: tracks pending state and reports the outcome as a toast. */
export function useAction() {
  const [pending, startTransition] = useTransition();
  const run = useCallback(
    <T>(
      action: () => Promise<ActionResult<T>>,
      options: { success?: string; onSuccess?: (data: T) => void } = {},
    ) => {
      startTransition(async () => {
        try {
          const result = await action();
          if (!result.ok) {
            toast.error(result.error);
            return;
          }
          const message = options.success ?? result.message;
          if (message) toast.success(message);
          options.onSuccess?.(result.data);
        } catch {
          toast.error("The request did not go through. Check your connection and try again.");
        }
      });
    },
    [],
  );
  return { pending, run };
}

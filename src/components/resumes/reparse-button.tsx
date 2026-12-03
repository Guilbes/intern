"use client";

import { RefreshCw } from "lucide-react";
import { reparseResumeVersion } from "@/app/(app)/resumes/actions";
import { useAction } from "@/components/shared/use-action";
import { Button } from "@/components/ui/button";

export function ReparseButton({ versionId }: { versionId: string }) {
  const { pending, run } = useAction();
  return (
    <Button
      disabled={pending}
      onClick={() => run(() => reparseResumeVersion(versionId), { success: "Read the file again." })}
    >
      <RefreshCw aria-hidden className={pending ? "animate-spin" : undefined} /> Try reading the file again
    </Button>
  );
}

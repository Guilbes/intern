"use client";

import { RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { generateReportNow } from "@/app/(app)/reports/actions";
import { useAction } from "@/components/shared/use-action";
import { Button } from "@/components/ui/button";

export function GenerateReportButton({ hasCurrent }: { hasCurrent: boolean }) {
  const { pending, run } = useAction();
  const router = useRouter();
  return (
    <Button
      disabled={pending}
      onClick={() =>
        run(generateReportNow, {
          success: "Report generated from your current data.",
          onSuccess: (data) => router.push(`/reports/${data.id}`),
        })
      }
    >
      <RefreshCw aria-hidden className={pending ? "animate-spin" : undefined} />{" "}
      {pending ? "Generating…" : hasCurrent ? "Refresh this week's report" : "Generate this week's report"}
    </Button>
  );
}

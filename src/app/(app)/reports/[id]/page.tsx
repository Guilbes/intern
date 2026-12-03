import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ReportView } from "@/components/reports/report-view";
import { LocalDateTime } from "@/components/shared/local-time";
import { PageHeader } from "@/components/shared/page-header";
import { formatDate } from "@/lib/dates";
import { parseWeeklyReport } from "@/lib/domain/schemas";
import { requireSession } from "@/server/auth";

export const metadata: Metadata = { title: "Weekly Report" };

export default async function ReportPage({ params }: PageProps<"/reports/[id]">) {
  const { supabase, user } = await requireSession();
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) notFound();
  const { data, error } = await supabase
    .from("weekly_reports")
    .select("week_start, generated_at, report, run_id")
    .eq("id", id.data)
    .eq("user_id", user.id)
    .maybeSingle();
  if (error) throw new Error(`Could not load the report: ${error.message}`);
  if (!data) notFound();
  const report = parseWeeklyReport(data.report);

  return (
    <>
      <Link
        href="/reports"
        className="text-muted-foreground hover:text-foreground mb-3 inline-flex items-center gap-1 text-[13px]"
      >
        <ArrowLeft className="size-3.5" aria-hidden /> Weekly Reports
      </Link>
      <PageHeader
        title={`Week of ${formatDate(data.week_start)}`}
        description={
          data.run_id ? "Generated after a research run." : "Generated on demand from stored data."
        }
      />
      <p className="text-muted-foreground -mt-4 mb-4 text-xs">
        Generated <LocalDateTime iso={data.generated_at} />. Listings may have changed since then; open one to
        see its current status.
      </p>
      {report ? (
        <ReportView report={report} />
      ) : (
        <p className="text-muted-foreground text-[13px]">
          This report was saved in a format that can no longer be read.
        </p>
      )}
    </>
  );
}

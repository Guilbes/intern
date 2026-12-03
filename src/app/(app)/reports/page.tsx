import { ScrollText } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { GenerateReportButton } from "@/components/reports/generate-report-button";
import { ReportView } from "@/components/reports/report-view";
import { EmptyState } from "@/components/shared/empty-state";
import { LocalDateTime } from "@/components/shared/local-time";
import { PageHeader } from "@/components/shared/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDate, weekStart } from "@/lib/dates";
import { parseWeeklyReport } from "@/lib/domain/schemas";
import { requireSession } from "@/server/auth";

export const metadata: Metadata = { title: "Weekly Reports" };

export default async function ReportsPage() {
  const { supabase, user } = await requireSession();
  const { data, error } = await supabase
    .from("weekly_reports")
    .select("id, week_start, generated_at, report, run_id")
    .eq("user_id", user.id)
    .order("week_start", { ascending: false })
    .limit(26);
  if (error) throw new Error(`Could not load reports: ${error.message}`);
  const reports = data ?? [];
  const latest = reports[0];
  const latestReport = latest ? parseWeeklyReport(latest.report) : null;
  const currentWeek = weekStart(new Date());

  return (
    <>
      <PageHeader
        title="Weekly Reports"
        description="A report is written after each weekly research run. You can also generate one at any time from the data already collected."
        actions={<GenerateReportButton hasCurrent={latest?.week_start === currentWeek} />}
      />
      {!latest ? (
        <Card>
          <EmptyState
            icon={ScrollText}
            title="No reports yet"
            description="Reports are created automatically after the weekly research run, or you can generate one now from whatever has been collected so far."
          />
        </Card>
      ) : (
        <div className="flex flex-col gap-6">
          <section aria-labelledby="latest-report">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="latest-report" className="text-[15px] font-semibold">
                Week of {formatDate(latest.week_start)}
              </h2>
              <p className="text-muted-foreground text-xs">
                Generated <LocalDateTime iso={latest.generated_at} /> ·{" "}
                {latest.run_id ? "after a research run" : "on demand"}
              </p>
            </div>
            {latestReport ? (
              <ReportView report={latestReport} />
            ) : (
              <p className="text-muted-foreground text-[13px]">
                This report was saved in a format that can no longer be read. Generate a new one.
              </p>
            )}
          </section>

          {reports.length > 1 ? (
            <Card>
              <CardHeader>
                <CardTitle>Earlier reports</CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="divide-border divide-y">
                  {reports.slice(1).map((row) => {
                    const report = parseWeeklyReport(row.report);
                    return (
                      <li
                        key={row.id}
                        className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-[13px]"
                      >
                        <Link href={`/reports/${row.id}`} className="font-medium hover:underline">
                          Week of {formatDate(row.week_start)}
                        </Link>
                        <span className="tabular text-muted-foreground text-xs">
                          {report
                            ? `${report.totals.newListings} new · ${report.totals.verifiedListings} verified · ${report.totals.matchingListings} strong matches`
                            : "Unreadable report"}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </CardContent>
            </Card>
          ) : null}
        </div>
      )}
    </>
  );
}

import { Check, Minus, Radar, X } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ResearchConsole } from "@/components/research/research-console";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, Td, Th } from "@/components/ui/misc";
import { formatDateTime } from "@/lib/dates";
import { INTERNSHIP_CATEGORIES, type Tone } from "@/lib/domain/enums";
import { integrationStatus } from "@/lib/env";
import { requireSession } from "@/server/auth";

export const metadata: Metadata = { title: "AI Research Agent" };

const RUN_STATUS: Record<string, { label: string; tone: Tone }> = {
  queued: { label: "Queued", tone: "neutral" },
  running: { label: "Running", tone: "info" },
  succeeded: { label: "Finished", tone: "good" },
  partial: { label: "Finished with errors", tone: "warning" },
  failed: { label: "Failed", tone: "critical" },
};

function stat(stats: unknown, key: string): number {
  if (stats && typeof stats === "object" && !Array.isArray(stats)) {
    const value = (stats as Record<string, unknown>)[key];
    if (typeof value === "number") return value;
  }
  return 0;
}

export default async function ResearchPage() {
  const { supabase, user } = await requireSession();
  const [profile, runs, companies, watch] = await Promise.all([
    supabase
      .from("profiles")
      .select("preferred_categories, weekly_research_enabled")
      .eq("id", user.id)
      .maybeSingle(),
    supabase
      .from("research_runs")
      .select("id, user_id, trigger, status, stats, created_at, finished_at, error")
      .order("created_at", { ascending: false })
      .limit(12),
    supabase
      .from("companies")
      .select("id", { count: "exact", head: true })
      .eq("is_active", true)
      .not("ats_provider", "is", null)
      .neq("source_status", "not_found"),
    supabase
      .from("user_company_watchlist")
      .select("company_id", { count: "exact", head: true })
      .eq("user_id", user.id),
  ]);
  for (const result of [profile, runs, companies, watch])
    if (result.error) throw new Error(`Could not load research data: ${result.error.message}`);

  const integrations = integrationStatus();
  const history = runs.data ?? [];
  const openOwn = history.find(
    (run) => run.user_id === user.id && (run.status === "queued" || run.status === "running"),
  );
  const latestOwn = history.find((run) => run.user_id === user.id);
  const feedCount = companies.count ?? 0;
  const preferred = profile.data?.preferred_categories ?? [];

  const sources: Array<{ name: string; state: "on" | "off" | "unsupported"; detail: string }> = [
    {
      name: "Official company career feeds",
      state: feedCount > 0 ? "on" : "off",
      detail:
        feedCount > 0
          ? `${feedCount} companies are read directly from their own careers systems (Greenhouse, Lever, Ashby). This is the most reliable source and the only one that can confirm a posting is still listed.`
          : "No companies are being tracked yet. Add companies by their careers page in Settings.",
    },
    {
      name: "Job boards, university and government boards (web search)",
      state: integrations.webSearch ? "on" : "off",
      detail: integrations.webSearch
        ? `Searched through the ${integrations.searchProvider === "brave" ? "Brave" : "Tavily"} search API, which covers public pages on LinkedIn, Indeed, Wellfound, .edu and .gov sites. Results from job boards are treated as leads and checked against the company's own site.`
        : "Not configured. Set TAVILY_API_KEY or BRAVE_SEARCH_API_KEY on the server to search job boards and to collect public hiring evidence.",
    },
    {
      name: "USAJOBS (federal internships)",
      state: integrations.usajobs ? "on" : "off",
      detail: integrations.usajobs
        ? "Queried through the official USAJOBS API."
        : "Not configured. Set USAJOBS_API_KEY and USAJOBS_USER_AGENT on the server.",
    },
    {
      name: "AI extraction of requirements and evidence",
      state: integrations.openai ? "on" : "off",
      detail: integrations.openai
        ? "Requirements and evidence are read by the configured OpenAI model. Evidence links always come from real search results, and confidence is assigned by fixed rules."
        : "Not configured (OPENAI_API_KEY). Requirements and evidence are classified with keyword rules instead, which is less precise.",
    },
    {
      name: "Handshake",
      state: "unsupported",
      detail:
        "Handshake requires a student login and offers no public access, so it cannot be searched automatically. Add postings you find there by hand in the Application Tracker.",
    },
  ];

  return (
    <>
      <PageHeader
        title="AI Research Agent"
        description="Finds new internships, re-checks the ones already collected, removes expired postings, gathers hiring evidence and recalculates your matches."
      />

      <div className="grid gap-4 xl:grid-cols-[3fr_2fr]">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Run research</CardTitle>
              <CardDescription>
                Runs automatically every Monday at 10:00 UTC
                {profile.data?.weekly_research_enabled === false
                  ? " (weekly reports are turned off in your settings)"
                  : ""}
                . You can also start a run now; up to 4 per hour.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <ResearchConsole
              initialRunId={openOwn?.id ?? latestOwn?.id ?? null}
              defaultCategories={preferred.length > 0 ? preferred : [...INTERNSHIP_CATEGORIES]}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Sources</CardTitle>
              <CardDescription>
                What the agent can reach with the current server configuration.
                {(watch.count ?? 0) > 0
                  ? ` You follow ${watch.count} ${watch.count === 1 ? "company" : "companies"}; they are researched first.`
                  : ""}
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <ul className="flex flex-col gap-3">
              {sources.map((source) => (
                <li key={source.name} className="flex items-start gap-3">
                  <Badge
                    tone={source.state === "on" ? "good" : source.state === "off" ? "warning" : "neutral"}
                    className="mt-0.5 w-28 shrink-0 justify-center"
                  >
                    {source.state === "on" ? (
                      <Check aria-hidden />
                    ) : source.state === "off" ? (
                      <Minus aria-hidden />
                    ) : (
                      <X aria-hidden />
                    )}
                    {source.state === "on"
                      ? "Active"
                      : source.state === "off"
                        ? "Not configured"
                        : "Not supported"}
                  </Badge>
                  <div className="text-[13px]">
                    <p className="font-medium">{source.name}</p>
                    <p className="text-muted-foreground text-xs">{source.detail}</p>
                  </div>
                </li>
              ))}
            </ul>
            <p className="text-muted-foreground mt-4 text-xs">
              Manage followed companies in{" "}
              <Link href="/settings#companies" className="underline underline-offset-2">
                Settings
              </Link>
              .
            </p>
          </CardContent>
        </Card>
      </div>

      <Card className="mt-4">
        <CardHeader>
          <div>
            <CardTitle>Recent runs</CardTitle>
            <CardDescription>Your manual runs and the shared weekly runs.</CardDescription>
          </div>
        </CardHeader>
        {history.length === 0 ? (
          <EmptyState
            icon={Radar}
            title="No research has run yet"
            description="Start a run above. The first one usually takes a few minutes."
          />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Started</Th>
                <Th>Type</Th>
                <Th>Status</Th>
                <Th>New</Th>
                <Th>Verified</Th>
                <Th>Removed</Th>
                <Th>Evidence</Th>
                <Th>Finished</Th>
              </tr>
            </thead>
            <tbody>
              {history.map((run) => {
                const status = RUN_STATUS[run.status] ?? { label: run.status, tone: "neutral" as Tone };
                return (
                  <tr key={run.id}>
                    <Td className="whitespace-nowrap">{formatDateTime(run.created_at)}</Td>
                    <Td>{run.trigger === "scheduled" ? "Weekly" : "Manual"}</Td>
                    <Td>
                      <Badge tone={status.tone} title={run.error ?? undefined}>
                        {status.label}
                      </Badge>
                    </Td>
                    <Td className="tabular">{stat(run.stats, "newListings")}</Td>
                    <Td className="tabular">{stat(run.stats, "verified")}</Td>
                    <Td className="tabular">
                      {stat(run.stats, "removedListings") + stat(run.stats, "closedListings")}
                    </Td>
                    <Td className="tabular">{stat(run.stats, "evidenceStored")}</Td>
                    <Td className="text-muted-foreground whitespace-nowrap">
                      {run.finished_at ? formatDateTime(run.finished_at) : "–"}
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}

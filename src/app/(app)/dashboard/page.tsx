import { ArrowRight, CalendarClock, GraduationCap, Radar, ScrollText } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { ScoreMeter } from "@/components/shared/score";
import { StatTile } from "@/components/shared/stat-tile";
import { VerificationBadge } from "@/components/shared/verification-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Meter } from "@/components/ui/misc";
import { formatDate, formatDateTime, relativeDays } from "@/lib/dates";
import {
  APPLICATION_STATUS_LABELS,
  CATEGORY_LABELS,
  PROFICIENCY_LABELS,
  TIER_META,
  VERIFICATION_TIERS,
} from "@/lib/domain/enums";
import { requireSession } from "@/server/auth";
import { getDashboard } from "@/server/dashboard/queries";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const { supabase, user } = await requireSession();
  const data = await getDashboard(supabase, user.id);
  const firstName = data.profile?.full_name?.split(" ")[0];
  const upcoming = [
    ...data.deadlines.map((d) => ({
      key: `d-${d.id}`,
      date: d.deadline,
      title: `Deadline: ${d.title}`,
      sub: `${d.company_name} · ${APPLICATION_STATUS_LABELS[d.status]}`,
      href: `/applications/${d.id}`,
    })),
    ...data.events.map((e) => ({
      key: `e-${e.id}`,
      date: e.scheduled_at,
      title: e.title,
      sub: e.applications ? `${e.applications.company_name} · ${e.applications.title}` : "",
      href: `/applications/${e.application_id}`,
    })),
  ]
    .filter((item): item is typeof item & { date: string } => Boolean(item.date))
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 6);

  return (
    <>
      <PageHeader
        title={firstName ? `Welcome back, ${firstName}` : "Dashboard"}
        description={
          data.lastRun
            ? `Last research run ${data.lastRun.status === "running" || data.lastRun.status === "queued" ? "is in progress" : `finished ${relativeDays(data.lastRun.finished_at ?? data.lastRun.created_at)}`}.`
            : "No research has run yet. Start one from the AI Research Agent."
        }
        actions={
          <Button asChild variant="primary">
            <Link href="/research">
              <Radar aria-hidden /> Research agent
            </Link>
          </Button>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          label="Internships discovered"
          value={data.stats.discovered}
          context={`${data.stats.active} currently active`}
          href="/internships?show=all"
        />
        <StatTile
          label="Verified opportunities"
          value={data.stats.verified}
          context="Confirmed live on an official careers system"
          href="/internships?tier=verified_active_posting"
        />
        <StatTile
          label="Matching your resume"
          value={data.hasResume ? data.stats.matching : "–"}
          context={
            data.hasResume
              ? `Score ${data.profile?.strong_match_threshold ?? 70} or higher`
              : "Upload a resume to see matches"
          }
          href={data.hasResume ? "/internships?sort=match" : "/resumes"}
        />
        <StatTile
          label="Applications submitted"
          value={data.stats.submitted}
          context="Applied, assessment, interview or decided"
          href="/applications"
        />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card className="min-w-0 lg:col-span-2">
          <CardHeader>
            <div>
              <CardTitle>Your Weekly Opportunities</CardTitle>
              <CardDescription>
                Active internships first seen in the last 7 days, best verified first. Suspicious listings are
                left out.
              </CardDescription>
            </div>
            <Button asChild variant="ghost" size="sm">
              <Link href="/internships?sort=newest">
                View all <ArrowRight aria-hidden />
              </Link>
            </Button>
          </CardHeader>
          {data.opportunities.length === 0 ? (
            <EmptyState
              icon={Radar}
              title="Nothing new this week yet"
              description="New internships appear here after a research run finds them. Runs happen weekly, or you can start one now."
              action={
                <Button asChild>
                  <Link href="/research">Open Research Agent</Link>
                </Button>
              }
            />
          ) : (
            <ul className="divide-border border-border divide-y border-t">
              {data.opportunities.map((listing) => (
                <li key={listing.id}>
                  <Link
                    href={`/internships/${listing.id}`}
                    className="hover:bg-muted/60 flex flex-wrap items-center gap-x-4 gap-y-1.5 px-4 py-3"
                  >
                    <div className="min-w-0 flex-1 basis-56">
                      <p className="truncate text-[13px] font-medium">{listing.title}</p>
                      <p className="text-muted-foreground truncate text-xs">
                        {listing.company_name} · {CATEGORY_LABELS[listing.category]}
                        {listing.location ? ` · ${listing.location}` : ""}
                      </p>
                    </div>
                    <VerificationBadge tier={listing.verification_tier} />
                    <div className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                      <span className="flex items-center gap-1.5">
                        Verification{" "}
                        <ScoreMeter
                          score={listing.verification_score}
                          label="Verification score"
                          className="min-w-0"
                        />
                      </span>
                      <span className="flex items-center gap-1.5">
                        Match{" "}
                        <ScoreMeter score={listing.matchScore} label="Match score" className="min-w-0" />
                      </span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Recommended next steps</CardTitle>
              <CardDescription>Based on your resume, applications and current listings.</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            {data.nextSteps.length === 0 ? (
              <p className="text-muted-foreground text-[13px]">
                You are up to date. New steps appear when listings, deadlines or skill gaps change.
              </p>
            ) : (
              <ol className="flex flex-col gap-3">
                {data.nextSteps.map((step, index) => (
                  <li key={step.title} className="flex gap-3">
                    <span className="tabular border-border-strong text-muted-foreground mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border text-[11px] font-medium">
                      {index + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="text-[13px] font-medium">{step.title}</p>
                      <p className="text-muted-foreground text-xs">{step.detail}</p>
                      <Link
                        href={step.href}
                        className="text-accent mt-1 inline-flex items-center gap-1 text-xs font-medium hover:underline"
                      >
                        {step.action} <ArrowRight className="size-3" aria-hidden />
                      </Link>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Upcoming deadlines</CardTitle>
          </CardHeader>
          {upcoming.length === 0 ? (
            <EmptyState
              icon={CalendarClock}
              title="No upcoming dates"
              description="Deadlines, interviews and follow-ups from your tracked applications show up here."
              className="py-6"
            />
          ) : (
            <ul className="divide-border border-border divide-y border-t">
              {upcoming.map((item) => (
                <li key={item.key}>
                  <Link
                    href={item.href}
                    className="hover:bg-muted/60 flex items-start justify-between gap-3 px-4 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-medium">{item.title}</p>
                      <p className="text-muted-foreground truncate text-xs">{item.sub}</p>
                    </div>
                    <div className="shrink-0 text-right text-xs">
                      <p className="font-medium">
                        {item.date.length > 10 ? formatDateTime(item.date) : formatDate(item.date)}
                      </p>
                      <p className="text-muted-foreground">{relativeDays(item.date)}</p>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Skills in development</CardTitle>
            <Button asChild variant="ghost" size="sm">
              <Link href="/roadmap">Roadmap</Link>
            </Button>
          </CardHeader>
          {data.learning.length === 0 && data.goals.length === 0 ? (
            <EmptyState
              icon={GraduationCap}
              title="No skills in progress"
              description="Mark a skill as learning or set a goal in your roadmap to track it here."
              className="py-6"
            />
          ) : (
            <CardContent className="flex flex-col gap-3">
              {data.learning.map((skill) => (
                <div key={skill.slug}>
                  <div className="mb-1 flex items-center justify-between text-[13px]">
                    <span className="font-medium">{skill.name}</span>
                    <span className="text-muted-foreground text-xs">
                      {PROFICIENCY_LABELS[skill.proficiency] ?? "Not started"}
                    </span>
                  </div>
                  <Meter value={skill.proficiency} max={4} label={`${skill.name} proficiency`} />
                </div>
              ))}
              {data.goals.map((goal) => (
                <div key={goal.id}>
                  <div className="mb-1 flex items-center justify-between gap-2 text-[13px]">
                    <span className="truncate font-medium">{goal.title}</span>
                    <span className="text-muted-foreground shrink-0 text-xs">
                      {goal.target_date ? `Due ${formatDate(goal.target_date)}` : `${goal.progress}%`}
                    </span>
                  </div>
                  <Meter value={goal.progress} label={`${goal.title} progress`} />
                </div>
              ))}
            </CardContent>
          )}
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Weekly report</CardTitle>
            <Button asChild variant="ghost" size="sm">
              <Link href="/reports">All reports</Link>
            </Button>
          </CardHeader>
          {data.report ? (
            <CardContent>
              <p className="text-muted-foreground text-xs">Week of {formatDate(data.report.weekStart)}</p>
              <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 text-[13px]">
                {[
                  ["New internships", data.report.totals.newListings],
                  ["Verified", data.report.totals.verifiedListings],
                  ["Matching you", data.report.totals.matchingListings],
                  ["Expired", data.report.totals.expiredThisWeek],
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-muted-foreground text-xs">{label}</dt>
                    <dd className="tabular text-lg font-semibold">{value}</dd>
                  </div>
                ))}
              </dl>
              <Button asChild size="sm" className="mt-4">
                <Link href={`/reports/${data.report.id}`}>Read report</Link>
              </Button>
            </CardContent>
          ) : (
            <EmptyState
              icon={ScrollText}
              title="No report yet"
              description="A report is written at the end of each weekly research run."
              className="py-6"
            />
          )}
        </Card>
      </div>

      <Card className="mt-4">
        <CardHeader>
          <div>
            <CardTitle>How active listings are verified</CardTitle>
            <CardDescription>
              Every listing is placed in exactly one of these groups. None of them is a promise that a company
              will hire.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="grid gap-x-8 gap-y-4 sm:grid-cols-2 xl:grid-cols-3">
          {VERIFICATION_TIERS.map((tier) => (
            <Link key={tier} href={`/internships?tier=${tier}`} className="group flex flex-col gap-1.5">
              <span className="tabular text-lg font-semibold">{data.tiers[tier]}</span>
              <VerificationBadge tier={tier} className="self-start" />
              <span className="text-muted-foreground group-hover:text-foreground text-xs">
                {TIER_META[tier].description.split(". ")[0]?.replace(/\.$/, "")}.
              </span>
            </Link>
          ))}
        </CardContent>
      </Card>
      {!data.hasResume ? (
        <p className="text-muted-foreground mt-4 text-xs">
          <Badge tone="info">Tip</Badge> Match scores stay empty until you upload a resume in the{" "}
          <Link href="/resumes" className="underline underline-offset-2">
            Resume Center
          </Link>
          .
        </p>
      ) : null}
    </>
  );
}

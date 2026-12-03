import { ClipboardList } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { CalendarMonth, type CalendarItem } from "@/components/applications/calendar-month";
import { NewApplicationDialog } from "@/components/applications/new-application-dialog";
import { STATUS_TONES } from "@/components/applications/status";
import { StatusSelect } from "@/components/applications/status-select";
import { EmptyState } from "@/components/shared/empty-state";
import { LocalDateTime } from "@/components/shared/local-time";
import { PageHeader } from "@/components/shared/page-header";
import { StatTile } from "@/components/shared/stat-tile";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, Td, Th } from "@/components/ui/misc";
import { addDays, formatDate, relativeDays, toIsoDate } from "@/lib/dates";
import {
  APPLICATION_STATUSES,
  APPLICATION_STATUS_LABELS,
  SUBMITTED_STATUSES,
  type ApplicationStatus,
} from "@/lib/domain/enums";
import { cn } from "@/lib/utils";
import { requireSession } from "@/server/auth";

export const metadata: Metadata = { title: "Application Tracker" };

const VIEWS = [
  { key: "list", label: "Applications" },
  { key: "calendar", label: "Calendar" },
  { key: "history", label: "History" },
] as const;
type View = (typeof VIEWS)[number]["key"];

const single = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

export default async function ApplicationsPage({ searchParams }: PageProps<"/applications">) {
  const { supabase, user } = await requireSession();
  const params = await searchParams;
  const view: View = VIEWS.find((item) => item.key === single(params.view))?.key ?? "list";
  const statusFilter = APPLICATION_STATUSES.find((status) => status === single(params.status)) ?? null;
  const now = new Date();
  const monthParam = single(params.month);
  const month =
    monthParam && /^\d{4}-(0[1-9]|1[0-2])$/.test(monthParam) ? monthParam : toIsoDate(now).slice(0, 7);

  const [applicationsResult, resumesResult, upcomingResult] = await Promise.all([
    supabase
      .from("applications")
      .select("id, listing_id, company_name, title, status, applied_at, deadline, updated_at")
      .eq("user_id", user.id)
      .order("updated_at", { ascending: false }),
    supabase
      .from("resume_versions")
      .select("id, label, is_primary")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("application_events")
      .select("id, application_id, kind, title, scheduled_at")
      .eq("user_id", user.id)
      .in("kind", ["interview", "follow_up"])
      .gte("scheduled_at", now.toISOString())
      .order("scheduled_at"),
  ]);
  for (const result of [applicationsResult, resumesResult, upcomingResult])
    if (result.error) throw new Error(`Could not load applications: ${result.error.message}`);
  const applications = applicationsResult.data ?? [];
  const resumes = (resumesResult.data ?? []).map((resume) => ({
    id: resume.id,
    label: resume.label,
    isPrimary: resume.is_primary,
  }));
  const nextEvent = new Map<string, { title: string; scheduledAt: string }>();
  for (const event of upcomingResult.data ?? [])
    if (event.scheduled_at && !nextEvent.has(event.application_id))
      nextEvent.set(event.application_id, { title: event.title, scheduledAt: event.scheduled_at });

  const counts = new Map<ApplicationStatus, number>();
  for (const application of applications)
    counts.set(application.status, (counts.get(application.status) ?? 0) + 1);
  const count = (...statuses: ApplicationStatus[]) =>
    statuses.reduce((sum, status) => sum + (counts.get(status) ?? 0), 0);
  const today = toIsoDate(now);
  const interviewCount = (upcomingResult.data ?? []).filter((event) => event.kind === "interview").length;
  const byId = new Map(applications.map((application) => [application.id, application]));
  const name = (application: { company_name: string; title: string }) =>
    `${application.title} at ${application.company_name}`;

  return (
    <>
      <PageHeader
        title="Application Tracker"
        description="Your own record of where each application stands. Changing a status here never contacts an employer or submits anything."
        actions={<NewApplicationDialog resumes={resumes} />}
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          label="Not yet applied"
          value={count("interested", "saved", "planning_to_apply")}
          context="Interested, saved or planning to apply"
        />
        <StatTile
          label="Applications submitted"
          value={count(...SUBMITTED_STATUSES)}
          context="Every status from Applied onward"
        />
        <StatTile
          label="In assessment or interview"
          value={count("assessment", "interview")}
          context={
            interviewCount === 1
              ? "1 upcoming interview scheduled"
              : `${interviewCount} upcoming interviews scheduled`
          }
        />
        <StatTile
          label="Decisions received"
          value={count("accepted", "rejected")}
          context={`${count("accepted")} accepted · ${count("rejected")} rejected`}
        />
      </div>

      <nav aria-label="Tracker views" className="border-border mt-6 flex gap-4 border-b">
        {VIEWS.map((item) => (
          <Link
            key={item.key}
            href={item.key === "list" ? "/applications" : `/applications?view=${item.key}`}
            aria-current={view === item.key ? "page" : undefined}
            className={cn(
              "-mb-px border-b-2 px-0.5 pb-2 text-[13px] font-medium",
              view === item.key
                ? "border-foreground text-foreground"
                : "text-muted-foreground hover:text-foreground border-transparent",
            )}
          >
            {item.label}
          </Link>
        ))}
      </nav>

      {applications.length === 0 ? (
        <Card className="mt-4">
          <EmptyState
            icon={ClipboardList}
            title="No applications tracked yet"
            description="Save an internship from Find Internships, or add one you found elsewhere."
            action={
              <Button asChild>
                <Link href="/internships">Find internships</Link>
              </Button>
            }
          />
        </Card>
      ) : view === "list" ? (
        <ListView
          applications={
            statusFilter
              ? applications.filter((application) => application.status === statusFilter)
              : applications
          }
          statusFilter={statusFilter}
          counts={counts}
          total={applications.length}
          nextEvent={nextEvent}
          today={today}
          now={now}
        />
      ) : view === "calendar" ? (
        <Card className="mt-4">
          <CardContent className="pt-5">
            <CalendarView month={month} applications={applications} supabase={supabase} userId={user.id} />
          </CardContent>
        </Card>
      ) : (
        <HistoryView
          supabase={supabase}
          userId={user.id}
          nameOf={(id) => (byId.get(id) ? name(byId.get(id)!) : "Application")}
        />
      )}
    </>
  );
}

type ApplicationRow = {
  id: string;
  listing_id: string | null;
  company_name: string;
  title: string;
  status: ApplicationStatus;
  applied_at: string | null;
  deadline: string | null;
  updated_at: string;
};
type Client = Awaited<ReturnType<typeof requireSession>>["supabase"];

function ListView({
  applications,
  statusFilter,
  counts,
  total,
  nextEvent,
  today,
  now,
}: {
  applications: ApplicationRow[];
  statusFilter: ApplicationStatus | null;
  counts: Map<ApplicationStatus, number>;
  total: number;
  nextEvent: Map<string, { title: string; scheduledAt: string }>;
  today: string;
  now: Date;
}) {
  const chip = (active: boolean) =>
    cn(
      "rounded-full border px-2.5 py-1 text-xs font-medium",
      active
        ? "border-foreground bg-foreground text-background"
        : "border-border text-muted-foreground hover:text-foreground",
    );
  return (
    <>
      <nav aria-label="Filter by status" className="mt-4 flex flex-wrap gap-1.5">
        <Link
          href="/applications"
          className={chip(statusFilter === null)}
          aria-current={statusFilter === null ? "true" : undefined}
        >
          All <span className="tabular">{total}</span>
        </Link>
        {APPLICATION_STATUSES.filter(
          (status) => (counts.get(status) ?? 0) > 0 || status === statusFilter,
        ).map((status) => (
          <Link
            key={status}
            href={`/applications?status=${status}`}
            className={chip(statusFilter === status)}
            aria-current={statusFilter === status ? "true" : undefined}
          >
            {APPLICATION_STATUS_LABELS[status]} <span className="tabular">{counts.get(status) ?? 0}</span>
          </Link>
        ))}
      </nav>
      <Card className="mt-3">
        {applications.length === 0 ? (
          <p className="text-muted-foreground px-5 py-8 text-center text-[13px]">
            No applications have this status.
          </p>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Internship</Th>
                <Th>Status</Th>
                <Th>Applied</Th>
                <Th>Deadline</Th>
                <Th>Next event</Th>
              </tr>
            </thead>
            <tbody>
              {applications.map((application) => {
                const upcoming = nextEvent.get(application.id);
                const open = !SUBMITTED_STATUSES.includes(application.status);
                const overdue = open && application.deadline !== null && application.deadline < today;
                const dueSoon =
                  open &&
                  application.deadline !== null &&
                  !overdue &&
                  application.deadline <= toIsoDate(addDays(now, 7));
                return (
                  <tr key={application.id}>
                    <Td className="max-w-80">
                      <Link href={`/applications/${application.id}`} className="font-medium hover:underline">
                        {application.title}
                      </Link>
                      <span className="text-muted-foreground block truncate text-xs">
                        {application.company_name}
                        {application.listing_id ? "" : " · added manually"}
                      </span>
                    </Td>
                    <Td>
                      <StatusSelect
                        key={application.status}
                        applicationId={application.id}
                        status={application.status}
                        label={`${application.title} at ${application.company_name}`}
                      />
                    </Td>
                    <Td className="text-muted-foreground whitespace-nowrap">
                      {formatDate(application.applied_at, "Not yet")}
                    </Td>
                    <Td className="whitespace-nowrap">
                      {application.deadline ? (
                        <>
                          <span className={overdue ? "text-muted-foreground" : undefined}>
                            {formatDate(application.deadline)}
                          </span>
                          {overdue ? (
                            <Badge tone="critical" className="ml-2">
                              Passed
                            </Badge>
                          ) : dueSoon ? (
                            <Badge tone="warning" className="ml-2">
                              {application.deadline === today
                                ? "Due today"
                                : `Due ${relativeDays(`${application.deadline}T23:59:59Z`, now)}`}
                            </Badge>
                          ) : null}
                        </>
                      ) : (
                        <span className="text-muted-foreground">Not listed</span>
                      )}
                    </Td>
                    <Td className="max-w-56 text-xs">
                      {upcoming ? (
                        <>
                          <span className="block truncate font-medium">{upcoming.title}</span>
                          <LocalDateTime iso={upcoming.scheduledAt} className="text-muted-foreground" />
                        </>
                      ) : (
                        <span className="text-muted-foreground">None scheduled</span>
                      )}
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

async function CalendarView({
  month,
  applications,
  supabase,
  userId,
}: {
  month: string;
  applications: ApplicationRow[];
  supabase: Client;
  userId: string;
}) {
  const [year, index] = month.split("-").map(Number) as [number, number];
  // One day of padding on each side so events land on the right local day in any time zone.
  const from = new Date(Date.UTC(year, index - 1, 0));
  const to = new Date(Date.UTC(year, index, 2));
  const { data: events, error } = await supabase
    .from("application_events")
    .select("id, application_id, kind, title, scheduled_at")
    .eq("user_id", userId)
    .neq("kind", "status_change")
    .gte("scheduled_at", from.toISOString())
    .lt("scheduled_at", to.toISOString())
    .order("scheduled_at");
  if (error) throw new Error(`Could not load the calendar: ${error.message}`);

  const byId = new Map(applications.map((application) => [application.id, application]));
  const items: CalendarItem[] = [];
  for (const application of applications) {
    const href = `/applications/${application.id}`;
    if (application.deadline?.startsWith(month))
      items.push({
        id: `deadline-${application.id}`,
        kind: "deadline",
        label: `${application.company_name}: ${application.title}`,
        href,
        date: application.deadline,
      });
    if (application.applied_at?.startsWith(month))
      items.push({
        id: `applied-${application.id}`,
        kind: "applied",
        label: `${application.company_name}: ${application.title}`,
        href,
        date: application.applied_at,
      });
  }
  for (const event of events ?? []) {
    if (!event.scheduled_at || event.kind === "status_change") continue;
    const application = byId.get(event.application_id);
    items.push({
      id: event.id,
      kind: event.kind,
      label: application ? `${event.title} (${application.company_name})` : event.title,
      href: `/applications/${event.application_id}`,
      at: event.scheduled_at,
    });
  }
  return <CalendarMonth month={month} items={items} />;
}

async function HistoryView({
  supabase,
  userId,
  nameOf,
}: {
  supabase: Client;
  userId: string;
  nameOf: (applicationId: string) => string;
}) {
  const { data: events, error } = await supabase
    .from("application_events")
    .select("id, application_id, kind, title, scheduled_at, from_status, to_status, created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) throw new Error(`Could not load the history: ${error.message}`);
  const KIND_LABELS = {
    status_change: "Status",
    interview: "Interview",
    follow_up: "Follow-up",
    note: "Note",
  } as const;
  return (
    <Card className="mt-4">
      <CardHeader>
        <div>
          <CardTitle>Application history</CardTitle>
          <CardDescription>
            The 100 most recent status changes, interviews, reminders and notes across all applications,
            newest first.
          </CardDescription>
        </div>
      </CardHeader>
      <CardContent>
        {(events ?? []).length === 0 ? (
          <p className="text-muted-foreground text-[13px]">Nothing recorded yet.</p>
        ) : (
          <ul className="divide-border divide-y">
            {(events ?? []).map((event) => (
              <li
                key={event.id}
                className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-baseline sm:gap-4"
              >
                <LocalDateTime
                  iso={event.created_at}
                  className="text-muted-foreground w-56 shrink-0 text-xs"
                />
                <div className="min-w-0 flex-1 text-[13px]">
                  <span className="text-muted-foreground mr-2 text-xs">{KIND_LABELS[event.kind]}</span>
                  {event.kind === "status_change" && event.to_status ? (
                    <>
                      {event.from_status ? (
                        <>
                          <Badge tone={STATUS_TONES[event.from_status]}>
                            {APPLICATION_STATUS_LABELS[event.from_status]}
                          </Badge>
                          <span className="text-muted-foreground mx-1">to</span>
                        </>
                      ) : null}
                      <Badge tone={STATUS_TONES[event.to_status]}>
                        {APPLICATION_STATUS_LABELS[event.to_status]}
                      </Badge>
                    </>
                  ) : (
                    <span className="font-medium">{event.title}</span>
                  )}
                  <Link
                    href={`/applications/${event.application_id}`}
                    className="text-accent ml-2 hover:underline"
                  >
                    {nameOf(event.application_id)}
                  </Link>
                  {event.kind !== "status_change" && event.scheduled_at ? (
                    <span className="text-muted-foreground block text-xs">
                      Scheduled for <LocalDateTime iso={event.scheduled_at} />
                    </span>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

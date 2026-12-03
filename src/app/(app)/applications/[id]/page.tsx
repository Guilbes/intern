import { ArrowLeft, Bell, Flag, RefreshCw, StickyNote, Trash2, Users, type LucideIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { deleteApplication } from "@/app/(app)/applications/actions";
import { ApplicationForm } from "@/components/applications/application-form";
import { DraftPanel } from "@/components/applications/draft-panel";
import { AddEventDialog, DeleteEventButton } from "@/components/applications/event-form";
import { STATUS_TONES } from "@/components/applications/status";
import { StatusSelect } from "@/components/applications/status-select";
import { ConfirmButton } from "@/components/shared/confirm-button";
import { ExternalLink, hostOf, safeExternalUrl } from "@/components/shared/external-link";
import { LocalDateTime } from "@/components/shared/local-time";
import { PageHeader } from "@/components/shared/page-header";
import { VerificationBadge } from "@/components/shared/verification-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDate } from "@/lib/dates";
import { APPLICATION_STATUS_LABELS } from "@/lib/domain/enums";
import { isAiConfigured } from "@/server/ai/client";
import { requireSession } from "@/server/auth";

export const metadata: Metadata = { title: "Application" };

const EVENT_META: Record<
  "status_change" | "interview" | "follow_up" | "note",
  { label: string; icon: LucideIcon }
> = {
  status_change: { label: "Status change", icon: RefreshCw },
  interview: { label: "Interview", icon: Users },
  follow_up: { label: "Follow-up reminder", icon: Bell },
  note: { label: "Note", icon: StickyNote },
};

export default async function ApplicationPage({ params }: PageProps<"/applications/[id]">) {
  const { supabase, user } = await requireSession();
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) notFound();

  const [applicationResult, eventsResult, resumesResult] = await Promise.all([
    supabase.from("applications").select("*").eq("id", id.data).eq("user_id", user.id).maybeSingle(),
    supabase
      .from("application_events")
      .select("*")
      .eq("application_id", id.data)
      .eq("user_id", user.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("resume_versions")
      .select("id, label, is_primary, parse_status")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false }),
  ]);
  for (const result of [applicationResult, eventsResult, resumesResult])
    if (result.error) throw new Error(`Could not load the application: ${result.error.message}`);
  const application = applicationResult.data;
  if (!application) notFound();

  const { data: listing } = application.listing_id
    ? await supabase
        .from("internship_listings")
        .select("id, title, status, verification_tier, verification_score, last_verified_at, closed_at")
        .eq("id", application.listing_id)
        .maybeSingle()
    : { data: null };

  const events = eventsResult.data ?? [];
  const now = new Date().toISOString();
  const upcoming = events
    .filter((event) => event.kind !== "status_change" && event.scheduled_at && event.scheduled_at >= now)
    .sort((a, b) => (a.scheduled_at ?? "").localeCompare(b.scheduled_at ?? ""));
  const resumes = (resumesResult.data ?? []).map((resume) => ({
    id: resume.id,
    label: resume.label,
    isPrimary: resume.is_primary,
  }));
  const hasResume = (resumesResult.data ?? []).some(
    (resume) =>
      resume.parse_status === "parsed" && (resume.is_primary || resume.id === application.resume_version_id),
  );
  const applyUrl = safeExternalUrl(application.application_url);
  const name = `${application.title} at ${application.company_name}`;

  return (
    <>
      <Link
        href="/applications"
        className="text-muted-foreground hover:text-foreground mb-3 inline-flex items-center gap-1 text-[13px]"
      >
        <ArrowLeft className="size-3.5" aria-hidden /> Application Tracker
      </Link>
      <PageHeader
        title={application.title}
        description={`${application.company_name}${application.applied_at ? ` · Applied ${formatDate(application.applied_at)}` : " · Not yet applied"}${application.deadline ? ` · Deadline ${formatDate(application.deadline)}` : ""}`}
        actions={
          <>
            <StatusSelect
              key={application.status}
              applicationId={application.id}
              status={application.status}
              label={name}
            />
            <ConfirmButton
              action={deleteApplication.bind(null, application.id)}
              title={`Delete "${name}" from your tracker?`}
              description="The application, its notes and its history are permanently deleted. The internship listing itself is not affected."
              confirmLabel="Delete application"
              size="icon"
              ariaLabel="Delete application"
            >
              <Trash2 aria-hidden />
            </ConfirmButton>
          </>
        }
      />

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex min-w-0 flex-col gap-4">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Details</CardTitle>
                <CardDescription>
                  These fields are your own record. Saving them does not notify the employer.
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              <ApplicationForm
                key={application.updated_at}
                applicationId={application.id}
                resumes={resumes}
                initial={{
                  companyName: application.company_name,
                  title: application.title,
                  status: application.status,
                  appliedAt: application.applied_at,
                  deadline: application.deadline,
                  applicationUrl: application.application_url,
                  resumeVersionId: application.resume_version_id,
                  contactName: application.contact_name,
                  contactEmail: application.contact_email,
                  notes: application.notes,
                }}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>History</CardTitle>
                <CardDescription>
                  Status changes are recorded automatically. Add interviews, follow-up reminders and notes
                  yourself.
                </CardDescription>
              </div>
              <AddEventDialog applicationId={application.id} />
            </CardHeader>
            <CardContent>
              {events.length === 0 ? (
                <p className="text-muted-foreground text-[13px]">Nothing recorded yet.</p>
              ) : (
                <ol className="divide-border divide-y">
                  {events.map((event) => {
                    const meta = EVENT_META[event.kind];
                    return (
                      <li key={event.id} className="flex items-start gap-3 py-3">
                        <div className="border-border bg-muted text-muted-foreground mt-0.5 flex size-6 shrink-0 items-center justify-center rounded border">
                          <meta.icon className="size-3.5" aria-hidden />
                        </div>
                        <div className="min-w-0 flex-1 text-[13px]">
                          {event.kind === "status_change" && event.to_status ? (
                            <p className="flex flex-wrap items-center gap-1.5">
                              <span className="text-muted-foreground">
                                {event.from_status ? "Status changed from" : "Added to tracker as"}
                              </span>
                              {event.from_status ? (
                                <>
                                  <Badge tone={STATUS_TONES[event.from_status]}>
                                    {APPLICATION_STATUS_LABELS[event.from_status]}
                                  </Badge>
                                  <span className="text-muted-foreground">to</span>
                                </>
                              ) : null}
                              <Badge tone={STATUS_TONES[event.to_status]}>
                                {APPLICATION_STATUS_LABELS[event.to_status]}
                              </Badge>
                            </p>
                          ) : (
                            <p>
                              <span className="font-medium">{event.title}</span>
                              <span className="text-muted-foreground ml-2 text-xs">{meta.label}</span>
                            </p>
                          )}
                          {event.kind !== "status_change" && event.scheduled_at ? (
                            <p className="text-xs">
                              <LocalDateTime iso={event.scheduled_at} />
                            </p>
                          ) : null}
                          {event.notes ? (
                            <p className="text-muted-foreground mt-1 whitespace-pre-wrap">{event.notes}</p>
                          ) : null}
                          <p className="text-subtle-foreground mt-0.5 text-xs">
                            Recorded <LocalDateTime iso={event.created_at} />
                          </p>
                        </div>
                        {event.kind !== "status_change" ? (
                          <DeleteEventButton
                            eventId={event.id}
                            applicationId={application.id}
                            title={event.title}
                          />
                        ) : null}
                      </li>
                    );
                  })}
                </ol>
              )}
            </CardContent>
          </Card>
        </div>

        <aside className="flex min-w-0 flex-col gap-4">
          <Card>
            <CardHeader>
              <CardTitle>Coming up</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="flex flex-col gap-2.5 text-[13px]">
                {application.deadline ? (
                  <li className="flex items-start gap-2">
                    <Flag className="text-muted-foreground mt-0.5 size-3.5 shrink-0" aria-hidden />
                    <span>
                      <span className="font-medium">Application deadline</span>
                      <span className="text-muted-foreground block text-xs">
                        {formatDate(application.deadline)}
                      </span>
                    </span>
                  </li>
                ) : null}
                {upcoming.map((event) => {
                  const Icon = EVENT_META[event.kind].icon;
                  return (
                    <li key={event.id} className="flex items-start gap-2">
                      <Icon className="text-muted-foreground mt-0.5 size-3.5 shrink-0" aria-hidden />
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{event.title}</span>
                        {event.scheduled_at ? (
                          <LocalDateTime
                            iso={event.scheduled_at}
                            className="text-muted-foreground block text-xs"
                          />
                        ) : null}
                      </span>
                    </li>
                  );
                })}
                {!application.deadline && upcoming.length === 0 ? (
                  <li className="text-muted-foreground">No deadline, interview or reminder is scheduled.</li>
                ) : null}
              </ul>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Posting</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-3 text-[13px]">
              {listing ? (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <VerificationBadge tier={listing.verification_tier} />
                    <span className="tabular text-muted-foreground text-xs">
                      Verification score {listing.verification_score}/100
                    </span>
                  </div>
                  {listing.status !== "active" ? (
                    <p className="border-border bg-warning-surface text-warning rounded-md border px-3 py-2">
                      This posting is no longer listed as open
                      {listing.closed_at ? ` (closed ${formatDate(listing.closed_at)})` : ""}. If you already
                      applied, your application may still be under review.
                    </p>
                  ) : (
                    <p className="text-muted-foreground">
                      Last checked {formatDate(listing.last_verified_at, "not yet")}. The score reflects
                      evidence about the posting, not your chance of being hired.
                    </p>
                  )}
                  <Button asChild size="sm" className="self-start">
                    <Link href={`/internships/${listing.id}`}>View verification and match</Link>
                  </Button>
                </>
              ) : (
                <p className="text-muted-foreground">
                  {application.listing_id
                    ? "The linked posting is no longer available in this app."
                    : "You added this application manually, so this app has not verified the posting. Check that it is still open on the employer's own site."}
                </p>
              )}
              {applyUrl ? (
                <p>
                  <ExternalLink href={applyUrl}>Open application page ({hostOf(applyUrl)})</ExternalLink>
                  <span className="text-muted-foreground mt-1 block text-xs">
                    You apply on the employer&apos;s site yourself. This app never submits applications.
                  </span>
                </p>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>AI drafting help</CardTitle>
                <CardDescription>
                  Drafts use only your stored resume and this posting. You review, edit and send them
                  yourself.
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              <DraftPanel
                applicationId={application.id}
                aiConfigured={isAiConfigured()}
                hasResume={hasResume}
              />
            </CardContent>
          </Card>
        </aside>
      </div>
    </>
  );
}

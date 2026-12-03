import "server-only";
import { addDays, formatDate, formatDateTime, toIsoDate } from "@/lib/dates";
import { createAdminClient } from "@/lib/supabase/admin";
import { createNotifications, sendEmail, type NewNotification } from "@/server/notifications/service";
import { notifyTrackers } from "@/server/research/pipeline";

export type DailyResult = {
  expiredListings: number;
  deadlineReminders: number;
  eventReminders: number;
  emailsSent: number;
  purgedRateLimits: number;
  purgedJobs: number;
};

const REMINDER_DAYS = 3;

/**
 * Daily housekeeping: close listings whose deadline has passed, remind users about upcoming
 * deadlines, interviews and follow-ups, and trim operational tables.
 */
export async function runDailyMaintenance(now: Date = new Date()): Promise<DailyResult> {
  const admin = createAdminClient();
  const today = toIsoDate(now);

  // 1. Listings past their stated deadline are no longer accepting applications.
  const { data: expired, error: expireError } = await admin
    .from("internship_listings")
    .update({ status: "expired", closed_at: now.toISOString() })
    .eq("status", "active")
    .lt("deadline", today)
    .select("id, title, company_name");
  if (expireError) throw new Error(`Could not expire listings: ${expireError.message}`);
  await notifyTrackers(
    admin,
    (expired ?? []).map((listing) => ({
      listingId: listing.id,
      title: listing.title,
      companyName: listing.company_name,
    })),
    "removed",
  );

  // 2. Deadlines coming up for applications that have not been submitted yet.
  const { data: dueSoon, error: dueError } = await admin
    .from("applications")
    .select("id, user_id, title, company_name, deadline")
    .in("status", ["interested", "saved", "planning_to_apply"])
    .gte("deadline", today)
    .lte("deadline", toIsoDate(addDays(now, REMINDER_DAYS)));
  if (dueError) throw new Error(`Could not load upcoming deadlines: ${dueError.message}`);
  const deadlineNotices: NewNotification[] = (dueSoon ?? []).map((application) => ({
    userId: application.user_id,
    type: "deadline",
    title: `Deadline ${application.deadline === today ? "today" : formatDate(application.deadline)}: ${application.title}`,
    body: `${application.company_name}. You have not marked this application as submitted.`,
    link: `/applications/${application.id}`,
    dedupeKey: `deadline:${application.id}:${application.deadline}`,
  }));

  // 3. Interviews and follow-ups scheduled in the next 24 hours.
  const { data: events, error: eventError } = await admin
    .from("application_events")
    .select("id, user_id, application_id, kind, title, scheduled_at, applications(company_name, title)")
    .in("kind", ["interview", "follow_up"])
    .gte("scheduled_at", now.toISOString())
    .lte("scheduled_at", addDays(now, 1).toISOString());
  if (eventError) throw new Error(`Could not load upcoming events: ${eventError.message}`);
  const eventNotices: NewNotification[] = (events ?? []).map((event) => ({
    userId: event.user_id,
    type: "deadline",
    title: `${event.kind === "interview" ? "Interview" : "Follow-up"} ${formatDateTime(event.scheduled_at)}: ${event.title}`,
    body: event.applications ? `${event.applications.company_name} · ${event.applications.title}` : null,
    link: `/applications/${event.application_id}`,
    dedupeKey: `event:${event.id}:${event.scheduled_at}`,
  }));

  const created = await createNotifications(admin, [...deadlineNotices, ...eventNotices]);

  // One digest email per user who opted in (sent only if an email provider is configured).
  let emailsSent = 0;
  const byUser = new Map<string, NewNotification[]>();
  for (const notification of created)
    byUser.set(notification.userId, [...(byUser.get(notification.userId) ?? []), notification]);
  if (byUser.size > 0) {
    const { data: profiles } = await admin
      .from("profiles")
      .select("id, email_notifications")
      .in("id", [...byUser.keys()]);
    for (const profile of profiles ?? []) {
      if (!profile.email_notifications) continue;
      const { data: authUser } = await admin.auth.admin.getUserById(profile.id);
      const notices = byUser.get(profile.id) ?? [];
      if (!authUser.user?.email || notices.length === 0) continue;
      const sent = await sendEmail(
        authUser.user.email,
        notices.length === 1 && notices[0] ? notices[0].title : `${notices.length} upcoming internship dates`,
        notices.map((notice) => `${notice.title}${notice.body ? ` (${notice.body})` : ""}`),
        {
          label: "Open your application tracker",
          path: "/applications",
        },
      );
      if (sent) emailsSent += 1;
    }
  }

  // 4. Trim operational tables.
  const { data: purged } = await admin.rpc("purge_expired_rate_limits");
  const { data: oldJobs } = await admin
    .from("jobs")
    .delete()
    .in("status", ["succeeded", "failed"])
    .lt("finished_at", addDays(now, -30).toISOString())
    .select("id");

  return {
    expiredListings: expired?.length ?? 0,
    deadlineReminders: created.filter((notification) => notification.dedupeKey.startsWith("deadline:"))
      .length,
    eventReminders: created.filter((notification) => notification.dedupeKey.startsWith("event:")).length,
    emailsSent,
    purgedRateLimits: purged ?? 0,
    purgedJobs: oldJobs?.length ?? 0,
  };
}

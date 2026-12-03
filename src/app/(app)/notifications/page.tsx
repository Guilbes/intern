import { Bell } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import {
  NotificationBulkActions,
  NotificationRowActions,
} from "@/components/notifications/notification-actions";
import { EmptyState } from "@/components/shared/empty-state";
import { LocalDateTime } from "@/components/shared/local-time";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { NOTIFICATION_TYPE_LABELS } from "@/lib/domain/enums";
import { cn } from "@/lib/utils";
import { requireSession } from "@/server/auth";

export const metadata: Metadata = { title: "Notifications" };

/** Only in-app paths are followed from a notification, never an arbitrary address. */
const internalPath = (link: string | null) =>
  link && /^\/[a-z0-9]/i.test(link) && !link.startsWith("//") ? link : null;

export default async function NotificationsPage({ searchParams }: PageProps<"/notifications">) {
  const { supabase, user } = await requireSession();
  const unreadOnly = (await searchParams).filter === "unread";
  let query = supabase
    .from("notifications")
    .select("id, type, title, body, link, read_at, created_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(100);
  if (unreadOnly) query = query.is("read_at", null);
  const [{ data, error }, unreadResult, readResult] = await Promise.all([
    query,
    supabase
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .is("read_at", null),
    supabase
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .not("read_at", "is", null),
  ]);
  if (error) throw new Error(`Could not load notifications: ${error.message}`);
  const notifications = data ?? [];
  const unread = unreadResult.count ?? 0;
  const read = readResult.count ?? 0;
  const tab = (active: boolean) =>
    cn(
      "rounded-full border px-2.5 py-1 text-xs font-medium",
      active
        ? "border-foreground bg-foreground text-background"
        : "border-border text-muted-foreground hover:text-foreground",
    );

  return (
    <>
      <PageHeader
        title="Notifications"
        description="New internships, strong matches, deadlines, verification changes, expired listings, completed goals and weekly reports. Choose which ones you receive in Settings."
        actions={<NotificationBulkActions unread={unread} read={read} />}
      />
      <nav aria-label="Filter notifications" className="mb-3 flex gap-1.5">
        <Link
          href="/notifications"
          className={tab(!unreadOnly)}
          aria-current={!unreadOnly ? "true" : undefined}
        >
          All <span className="tabular">{unread + read}</span>
        </Link>
        <Link
          href="/notifications?filter=unread"
          className={tab(unreadOnly)}
          aria-current={unreadOnly ? "true" : undefined}
        >
          Unread <span className="tabular">{unread}</span>
        </Link>
      </nav>
      <Card>
        {notifications.length === 0 ? (
          <EmptyState
            icon={Bell}
            title={unreadOnly ? "No unread notifications" : "No notifications yet"}
            description={
              unreadOnly
                ? "You are caught up."
                : "Notifications appear after research runs, when deadlines approach and when a tracked listing changes."
            }
          />
        ) : (
          <ul className="divide-border divide-y">
            {notifications.map((notification) => {
              const href = internalPath(notification.link);
              const isUnread = notification.read_at === null;
              return (
                <li key={notification.id} className="flex items-start gap-3 px-4 py-3">
                  <span
                    className={cn(
                      "mt-1.5 size-2 shrink-0 rounded-full",
                      isUnread ? "bg-accent" : "bg-transparent",
                    )}
                    aria-hidden
                  />
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 text-[13px]">
                      {href ? (
                        <Link
                          href={href}
                          className={cn("hover:underline", isUnread ? "font-semibold" : "font-medium")}
                        >
                          {notification.title}
                        </Link>
                      ) : (
                        <span className={isUnread ? "font-semibold" : "font-medium"}>
                          {notification.title}
                        </span>
                      )}
                      <Badge>{NOTIFICATION_TYPE_LABELS[notification.type]}</Badge>
                      {isUnread ? <span className="sr-only">Unread</span> : null}
                    </p>
                    {notification.body ? (
                      <p className="text-muted-foreground mt-0.5 text-[13px]">{notification.body}</p>
                    ) : null}
                    <LocalDateTime
                      iso={notification.created_at}
                      className="text-subtle-foreground mt-0.5 block text-xs"
                    />
                  </div>
                  <NotificationRowActions id={notification.id} title={notification.title} unread={isUnread} />
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      {notifications.length === 100 ? (
        <p className="text-muted-foreground mt-2 text-xs">Showing the 100 most recent notifications.</p>
      ) : null}
    </>
  );
}

import "server-only";
import type { NotificationType } from "@/lib/domain/enums";
import { env } from "@/lib/env";
import type { AppSupabaseClient } from "@/lib/supabase/server";

export type NewNotification = {
  userId: string;
  type: NotificationType;
  title: string;
  body?: string | null;
  link?: string | null;
  /** The same key is only ever delivered once per user. */
  dedupeKey: string;
};

/**
 * Store in-app notifications, skipping types the user has muted and anything already sent.
 * Returns the notifications that were actually created.
 */
export async function createNotifications(
  admin: AppSupabaseClient,
  notifications: NewNotification[],
): Promise<NewNotification[]> {
  if (notifications.length === 0) return [];
  const userIds = [...new Set(notifications.map((notification) => notification.userId))];
  const { data: profiles, error: profileError } = await admin
    .from("profiles")
    .select("id, muted_notification_types")
    .in("id", userIds);
  if (profileError) throw new Error(`Could not load notification preferences: ${profileError.message}`);
  const muted = new Map(
    (profiles ?? []).map((profile) => [profile.id, new Set(profile.muted_notification_types)]),
  );

  const allowed = notifications.filter(
    (notification) => !muted.get(notification.userId)?.has(notification.type),
  );
  if (allowed.length === 0) return [];

  const { data, error } = await admin
    .from("notifications")
    .upsert(
      allowed.map((notification) => ({
        user_id: notification.userId,
        type: notification.type,
        title: notification.title.slice(0, 200),
        body: notification.body?.slice(0, 1000) ?? null,
        link: notification.link ?? null,
        dedupe_key: notification.dedupeKey,
      })),
      { onConflict: "user_id,dedupe_key", ignoreDuplicates: true },
    )
    .select("user_id, dedupe_key");
  if (error) throw new Error(`Could not create notifications: ${error.message}`);
  const created = new Set((data ?? []).map((row) => `${row.user_id}:${row.dedupe_key}`));
  return allowed.filter((notification) => created.has(`${notification.userId}:${notification.dedupeKey}`));
}

function escapeHtml(text: string): string {
  return text.replace(
    /[&<>"']/g,
    (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char,
  );
}

/**
 * Optional email delivery through Resend. Returns false (and sends nothing) when email is not
 * configured, so callers can treat email as best-effort.
 */
export async function sendEmail(
  to: string,
  subject: string,
  paragraphs: string[],
  link?: { label: string; path: string },
): Promise<boolean> {
  const e = env();
  if (!e.RESEND_API_KEY || !e.EMAIL_FROM) return false;
  const href = link ? new URL(link.path, e.NEXT_PUBLIC_APP_URL).toString() : null;
  const html = [
    ...paragraphs.map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`),
    href && link ? `<p><a href="${escapeHtml(href)}">${escapeHtml(link.label)}</a></p>` : "",
  ].join("\n");
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${e.RESEND_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({
        from: e.EMAIL_FROM,
        to,
        subject,
        html,
        text: [...paragraphs, href ?? ""].join("\n\n"),
      }),
      signal: AbortSignal.timeout(15_000),
    });
    return response.ok;
  } catch {
    return false;
  }
}

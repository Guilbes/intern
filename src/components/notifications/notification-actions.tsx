"use client";

import { Check, CheckCheck, Trash2 } from "lucide-react";
import {
  deleteNotification,
  deleteReadNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "@/app/(app)/notifications/actions";
import { ConfirmButton } from "@/components/shared/confirm-button";
import { useAction } from "@/components/shared/use-action";
import { Button } from "@/components/ui/button";

export function NotificationRowActions({
  id,
  title,
  unread,
}: {
  id: string;
  title: string;
  unread: boolean;
}) {
  const { pending, run } = useAction();
  return (
    <div className="flex shrink-0 items-center gap-1">
      {unread ? (
        <Button
          size="icon"
          variant="ghost"
          disabled={pending}
          aria-label={`Mark "${title}" as read`}
          onClick={() => run(() => markNotificationRead(id))}
        >
          <Check aria-hidden />
        </Button>
      ) : null}
      <Button
        size="icon"
        variant="ghost"
        disabled={pending}
        aria-label={`Delete "${title}"`}
        onClick={() => run(() => deleteNotification(id), { success: "Notification deleted." })}
      >
        <Trash2 aria-hidden />
      </Button>
    </div>
  );
}

export function NotificationBulkActions({ unread, read }: { unread: number; read: number }) {
  const { pending, run } = useAction();
  return (
    <>
      {unread > 0 ? (
        <Button
          disabled={pending}
          onClick={() => run(markAllNotificationsRead, { success: "All notifications marked as read." })}
        >
          <CheckCheck aria-hidden /> Mark all as read
        </Button>
      ) : null}
      {read > 0 ? (
        <ConfirmButton
          action={deleteReadNotifications}
          title="Delete all read notifications?"
          description="Read notifications are permanently deleted. Unread ones are kept."
          confirmLabel="Delete read notifications"
          success="Read notifications deleted."
          size="md"
        >
          <Trash2 aria-hidden /> Delete read
        </ConfirmButton>
      ) : null}
    </>
  );
}

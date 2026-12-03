"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionResult } from "@/lib/result";
import { runAction, UserError } from "@/server/action";

const refresh = () => revalidatePath("/", "layout");

function id(value: string): string {
  const parsed = z.uuid().safeParse(value);
  if (!parsed.success) throw new UserError("That notification no longer exists.");
  return parsed.data;
}

export async function markNotificationRead(notificationId: string): Promise<ActionResult> {
  return runAction("notification-read", async ({ supabase, user }) => {
    const { error } = await supabase
      .from("notifications")
      .update({ read_at: new Date().toISOString() })
      .eq("id", id(notificationId))
      .eq("user_id", user.id)
      .is("read_at", null);
    if (error) throw new Error(`Could not update the notification: ${error.message}`);
    refresh();
  });
}

export async function markAllNotificationsRead(): Promise<ActionResult> {
  return runAction("notification-read-all", async ({ supabase, user }) => {
    const { error } = await supabase
      .from("notifications")
      .update({ read_at: new Date().toISOString() })
      .eq("user_id", user.id)
      .is("read_at", null);
    if (error) throw new Error(`Could not update notifications: ${error.message}`);
    refresh();
  });
}

export async function deleteNotification(notificationId: string): Promise<ActionResult> {
  return runAction("notification-delete", async ({ supabase, user }) => {
    const { error } = await supabase
      .from("notifications")
      .delete()
      .eq("id", id(notificationId))
      .eq("user_id", user.id);
    if (error) throw new Error(`Could not delete the notification: ${error.message}`);
    refresh();
  });
}

export async function deleteReadNotifications(): Promise<ActionResult> {
  return runAction("notification-delete-read", async ({ supabase, user }) => {
    const { error } = await supabase
      .from("notifications")
      .delete()
      .eq("user_id", user.id)
      .not("read_at", "is", null);
    if (error) throw new Error(`Could not delete notifications: ${error.message}`);
    refresh();
  });
}

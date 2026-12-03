"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/lib/result";
import { runAction } from "@/server/action";

/** Permanently delete the user's assistant conversation. */
export async function clearConversation(): Promise<ActionResult> {
  return runAction("assistant-clear", async ({ supabase, user }) => {
    const { error } = await supabase.from("assistant_messages").delete().eq("user_id", user.id);
    if (error) throw new Error(`Could not clear the conversation: ${error.message}`);
    revalidatePath("/assistant");
  });
}

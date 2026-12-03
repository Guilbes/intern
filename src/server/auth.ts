import "server-only";
import type { User } from "@supabase/supabase-js";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { cache } from "react";
import { createClient, type AppSupabaseClient } from "@/lib/supabase/server";

export type Session = { user: User; supabase: AppSupabaseClient };

/** Verified user for this request (validated against the auth server, not just the cookie). */
export const getSession = cache(async (): Promise<Session | null> => {
  // Everything behind the session is per-user and time-dependent, so keep it out of any prerender.
  await io();
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) return null;
  return { user, supabase };
});

/** For pages and server actions: redirects signed-out visitors to the login page. */
export async function requireSession(): Promise<Session> {
  const session = await getSession();
  if (!session) redirect("/login");
  return session;
}

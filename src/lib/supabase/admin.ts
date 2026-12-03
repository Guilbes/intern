import "server-only";
import { createClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";
import type { Database } from "./database.types";
import type { AppSupabaseClient } from "./server";

let cached: AppSupabaseClient | undefined;

/**
 * Service-role client. It bypasses row-level security, so it is only used by trusted
 * server code (research pipeline, cron, queue) and never with user-supplied filters
 * that could reach another user's rows.
 */
export function createAdminClient(): AppSupabaseClient {
  if (cached) return cached;
  const e = env();
  cached = createClient<Database>(e.NEXT_PUBLIC_SUPABASE_URL, e.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return cached;
}

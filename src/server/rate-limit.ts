import "server-only";
import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Fixed-window rate limit backed by Postgres, so it holds across serverless instances.
 * Fails open if the limiter itself is unavailable: an outage there must not lock users out.
 */
export async function isWithinRateLimit(key: string, limit: number, windowSeconds: number): Promise<boolean> {
  try {
    const { data, error } = await createAdminClient().rpc("check_rate_limit", {
      p_key: key.slice(0, 200),
      p_limit: limit,
      p_window_seconds: windowSeconds,
    });
    if (error) {
      console.error("rate limit check failed:", error.message);
      return true;
    }
    return data;
  } catch (error) {
    console.error("rate limit check failed:", error);
    return true;
  }
}

/** A stable, non-reversible key for the caller's network address (used before sign-in). */
export async function clientAddressKey(): Promise<string> {
  const headerList = await headers();
  const forwarded = headerList.get("x-forwarded-for")?.split(",")[0]?.trim();
  const address = forwarded || headerList.get("x-real-ip") || "unknown";
  return createHash("sha256").update(address).digest("hex").slice(0, 32);
}

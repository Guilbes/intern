import { connection, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

/** Liveness and database reachability. Reveals nothing about configuration. */
export async function GET() {
  await connection(); // always answered live, never from a prerender
  try {
    const { error } = await createAdminClient().from("skills").select("id", { count: "exact", head: true });
    if (error) throw new Error(error.message);
    return NextResponse.json({ status: "ok" }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    console.error("health check failed:", error);
    return NextResponse.json(
      { status: "unavailable" },
      { status: 503, headers: { "cache-control": "no-store" } },
    );
  }
}

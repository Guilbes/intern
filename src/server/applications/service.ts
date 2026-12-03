import "server-only";
import type { ApplicationStatus } from "@/lib/domain/enums";
import { toIsoDate } from "@/lib/dates";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import { UserError } from "@/server/action";

/**
 * Add a listing to the user's tracker (or return the existing entry). This only records the user's
 * own intent: nothing is submitted to the employer.
 */
export async function trackListing(
  client: AppSupabaseClient,
  userId: string,
  listingId: string,
  status: ApplicationStatus = "saved",
): Promise<{ applicationId: string; created: boolean }> {
  const { data: existing, error: existingError } = await client
    .from("applications")
    .select("id")
    .eq("user_id", userId)
    .eq("listing_id", listingId)
    .maybeSingle();
  if (existingError) throw new Error(`Could not check the tracker: ${existingError.message}`);
  if (existing) return { applicationId: existing.id, created: false };

  const { data: listing, error: listingError } = await client
    .from("internship_listings")
    .select("id, title, company_name, apply_url, official_url, source_url, deadline")
    .eq("id", listingId)
    .maybeSingle();
  if (listingError) throw new Error(`Could not load the internship: ${listingError.message}`);
  if (!listing) throw new UserError("That internship no longer exists.", 404);

  const { data: resume } = await client
    .from("resume_versions")
    .select("id")
    .eq("user_id", userId)
    .eq("is_primary", true)
    .maybeSingle();
  const { data: created, error } = await client
    .from("applications")
    .insert({
      user_id: userId,
      listing_id: listing.id,
      company_name: listing.company_name.slice(0, 200),
      title: listing.title.slice(0, 300),
      status,
      applied_at: status === "applied" ? toIsoDate(new Date()) : null,
      deadline: listing.deadline,
      application_url: listing.apply_url ?? listing.official_url ?? listing.source_url,
      resume_version_id: resume?.id ?? null,
    })
    .select("id")
    .single();
  if (error) throw new Error(`Could not add to the tracker: ${error.message}`);
  return { applicationId: created.id, created: true };
}

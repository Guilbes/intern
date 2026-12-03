"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionResult } from "@/lib/result";
import { runAction, UserError } from "@/server/action";
import { trackListing } from "@/server/applications/service";

const id = z.uuid();

function listingId(value: unknown): string {
  const parsed = id.safeParse(value);
  if (!parsed.success) throw new UserError("That internship could not be found.");
  return parsed.data;
}

function refresh(listing: string) {
  revalidatePath("/internships");
  revalidatePath(`/internships/${listing}`);
  revalidatePath("/applications");
  revalidatePath("/dashboard");
}

/** Save a listing to the application tracker. Does not contact the employer. */
export async function saveListingToTracker(
  rawListingId: string,
): Promise<ActionResult<{ applicationId: string; created: boolean }>> {
  return runAction("listing-track", async ({ supabase, user }) => {
    const listing = listingId(rawListingId);
    const result = await trackListing(supabase, user.id, listing, "saved");
    refresh(listing);
    return result;
  });
}

export async function dismissListing(rawListingId: string): Promise<ActionResult> {
  return runAction("listing-dismiss", async ({ supabase, user }) => {
    const listing = listingId(rawListingId);
    const { error } = await supabase
      .from("dismissed_listings")
      .upsert(
        { user_id: user.id, listing_id: listing },
        { onConflict: "user_id,listing_id", ignoreDuplicates: true },
      );
    if (error) throw new Error(`Could not hide the listing: ${error.message}`);
    refresh(listing);
  });
}

export async function restoreListing(rawListingId: string): Promise<ActionResult> {
  return runAction("listing-restore", async ({ supabase, user }) => {
    const listing = listingId(rawListingId);
    const { error } = await supabase
      .from("dismissed_listings")
      .delete()
      .eq("user_id", user.id)
      .eq("listing_id", listing);
    if (error) throw new Error(`Could not restore the listing: ${error.message}`);
    refresh(listing);
  });
}

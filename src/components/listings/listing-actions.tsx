"use client";

import { BookmarkPlus, ClipboardList, EyeOff, Undo2 } from "lucide-react";
import Link from "next/link";
import { dismissListing, restoreListing, saveListingToTracker } from "@/app/(app)/internships/actions";
import { useAction } from "@/components/shared/use-action";
import { Button } from "@/components/ui/button";

export function ListingActions({
  listingId,
  applicationId,
  dismissed,
}: {
  listingId: string;
  applicationId: string | null;
  dismissed: boolean;
}) {
  const { pending, run } = useAction();
  return (
    <>
      {applicationId ? (
        <Button asChild>
          <Link href={`/applications/${applicationId}`}>
            <ClipboardList aria-hidden /> In your tracker
          </Link>
        </Button>
      ) : (
        <Button
          disabled={pending}
          onClick={() =>
            run(() => saveListingToTracker(listingId), { success: "Saved to your application tracker." })
          }
        >
          <BookmarkPlus aria-hidden /> Save to tracker
        </Button>
      )}
      {dismissed ? (
        <Button
          variant="ghost"
          disabled={pending}
          onClick={() =>
            run(() => restoreListing(listingId), { success: "Listing restored to your results." })
          }
        >
          <Undo2 aria-hidden /> Restore
        </Button>
      ) : (
        <Button
          variant="ghost"
          disabled={pending}
          onClick={() => run(() => dismissListing(listingId), { success: "Hidden from your results." })}
        >
          <EyeOff aria-hidden /> Not interested
        </Button>
      )}
    </>
  );
}

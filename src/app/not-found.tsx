import { Compass } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="flex min-h-screen items-center justify-center">
      <EmptyState
        icon={Compass}
        title="Page not found"
        description="This page does not exist, or it belongs to something you no longer have."
        action={
          <Button asChild variant="primary">
            <Link href="/dashboard">Back to the dashboard</Link>
          </Button>
        }
      />
    </main>
  );
}

import { Bell } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { MobileNav, Sidebar } from "@/components/layout/nav";
import { ThemeToggle } from "@/components/layout/theme";
import { UserMenu } from "@/components/layout/user-menu";
import { Skeleton } from "@/components/ui/misc";
import { requireSession } from "@/server/auth";
import { signOut } from "../(auth)/actions";

async function NotificationBell() {
  const { supabase, user } = await requireSession();
  const { count } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id)
    .is("read_at", null);
  const unread = count ?? 0;
  return (
    <Link
      href="/notifications"
      className="text-muted-foreground hover:bg-muted hover:text-foreground relative flex size-8 items-center justify-center rounded-md"
      aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
    >
      <Bell className="size-4" aria-hidden />
      {unread > 0 ? (
        <span className="bg-accent absolute top-1 right-1 flex min-w-3.5 items-center justify-center rounded-full px-1 text-[9px] leading-3.5 font-semibold text-white">
          {unread > 9 ? "9+" : unread}
        </span>
      ) : null}
    </Link>
  );
}

async function AccountMenu() {
  const { supabase, user } = await requireSession();
  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name")
    .eq("id", user.id)
    .maybeSingle();
  return (
    <UserMenu
      name={profile?.full_name || user.email || "Account"}
      email={user.email ?? ""}
      signOutAction={signOut}
    />
  );
}

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-screen">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="border-border bg-background/95 sticky top-0 z-30 flex h-12 items-center justify-between gap-2 border-b px-3 backdrop-blur lg:px-6">
          <MobileNav />
          <div className="ml-auto flex items-center gap-1">
            <ThemeToggle />
            <Suspense fallback={<Skeleton className="size-8" />}>
              <NotificationBell />
            </Suspense>
            <span className="ml-1.5">
              <Suspense fallback={<Skeleton className="size-7 rounded-full" />}>
                <AccountMenu />
              </Suspense>
            </span>
          </div>
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 lg:px-8 lg:py-8">{children}</main>
      </div>
    </div>
  );
}

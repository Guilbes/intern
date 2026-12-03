"use client";

import {
  Bot,
  ClipboardList,
  FileText,
  LayoutDashboard,
  Map as MapIcon,
  Menu,
  Radar,
  ScrollText,
  Search,
  Settings,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

type NavItem = { href: string; label: string; icon: LucideIcon };

const PRIMARY: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/internships", label: "Find Internships", icon: Search },
  { href: "/research", label: "AI Research Agent", icon: Radar },
  { href: "/resumes", label: "Resume Center", icon: FileText },
  { href: "/roadmap", label: "Skills Roadmap", icon: MapIcon },
  { href: "/applications", label: "Application Tracker", icon: ClipboardList },
  { href: "/reports", label: "Weekly Reports", icon: ScrollText },
];

const SECONDARY: NavItem[] = [
  { href: "/assistant", label: "Career Assistant", icon: Bot },
  { href: "/settings", label: "Settings", icon: Settings },
];

function NavList({ pathname, onNavigate }: { pathname: string | null; onNavigate?: () => void }) {
  const renderItem = (item: NavItem) => {
    const active = pathname !== null && (pathname === item.href || pathname.startsWith(`${item.href}/`));
    return (
      <li key={item.href}>
        <Link
          href={item.href}
          onClick={onNavigate}
          aria-current={active ? "page" : undefined}
          className={cn(
            "flex h-8 items-center gap-2.5 rounded-md px-2 text-[13px] font-medium transition-colors",
            active
              ? "bg-muted text-foreground"
              : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
          )}
        >
          <item.icon className="size-4 shrink-0" aria-hidden />
          {item.label}
        </Link>
      </li>
    );
  };
  return (
    <nav aria-label="Main" className="flex flex-1 flex-col justify-between gap-6 px-2 pb-3">
      <ul className="flex flex-col gap-0.5">{PRIMARY.map(renderItem)}</ul>
      <ul className="flex flex-col gap-0.5">{SECONDARY.map(renderItem)}</ul>
    </nav>
  );
}

function ActiveNavList({ onNavigate }: { onNavigate?: () => void }) {
  return <NavList pathname={usePathname()} onNavigate={onNavigate} />;
}

/** The current path is request data, so the highlighted item streams in behind a boundary; the links themselves do not wait. */
function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <Suspense fallback={<NavList pathname={null} onNavigate={onNavigate} />}>
      <ActiveNavList onNavigate={onNavigate} />
    </Suspense>
  );
}

function Brand() {
  return (
    <Link href="/dashboard" className="flex h-12 items-center gap-2 px-4 text-sm font-semibold">
      <span className="bg-primary text-primary-foreground flex size-6 items-center justify-center rounded">
        <Radar className="size-3.5" aria-hidden />
      </span>
      Internship Finder
    </Link>
  );
}

export function Sidebar() {
  return (
    <aside className="border-border bg-background sticky top-0 hidden h-screen w-56 shrink-0 flex-col border-r lg:flex">
      <Brand />
      <NavLinks />
    </aside>
  );
}

export function MobileNav() {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open navigation">
          <Menu aria-hidden />
        </Button>
      </DialogTrigger>
      <DialogContent title="Navigation" side="left" className="bg-background flex flex-col">
        <div className="flex h-full flex-col">
          <Brand />
          <NavLinks onNavigate={() => setOpen(false)} />
        </div>
      </DialogContent>
    </Dialog>
  );
}

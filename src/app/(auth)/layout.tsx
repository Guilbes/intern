import { Radar } from "lucide-react";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-4 py-12">
      <div className="mb-6 flex items-center gap-2 text-sm font-semibold">
        <span className="flex size-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
          <Radar className="size-4" aria-hidden />
        </span>
        Internship Finder
      </div>
      <div className="w-full max-w-sm rounded-lg border border-border bg-surface p-6">{children}</div>
      <p className="mt-6 max-w-sm text-center text-xs text-muted-foreground">
        Verification scores describe what could be confirmed about a posting. They are never a guarantee that a company will hire.
      </p>
    </main>
  );
}

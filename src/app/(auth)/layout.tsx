import { Radar } from "lucide-react";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-4 py-12">
      <div className="mb-6 flex items-center gap-2 text-sm font-semibold">
        <span className="bg-primary text-primary-foreground flex size-7 items-center justify-center rounded-md">
          <Radar className="size-4" aria-hidden />
        </span>
        Internship Finder
      </div>
      <div className="border-border bg-surface w-full max-w-sm rounded-lg border p-6">{children}</div>
      <p className="text-muted-foreground mt-6 max-w-sm text-center text-xs">
        Verification scores describe what could be confirmed about a posting. They are never a guarantee that
        a company will hire.
      </p>
    </main>
  );
}

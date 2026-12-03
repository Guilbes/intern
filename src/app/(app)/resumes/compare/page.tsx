import { ArrowLeft, Minus, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { PageHeader } from "@/components/shared/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDate } from "@/lib/dates";
import { parseResumeProfile } from "@/lib/domain/schemas";
import { requireSession } from "@/server/auth";
import { diffResumes, type ListDiff } from "@/server/resume/diff";

export const metadata: Metadata = { title: "Compare resumes" };

function DiffCard({ title, diff }: { title: string; diff: ListDiff }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <span className="text-xs text-muted-foreground">{diff.unchanged} unchanged</span>
      </CardHeader>
      <CardContent>
        {diff.added.length === 0 && diff.removed.length === 0 ? (
          <p className="text-[13px] text-muted-foreground">No changes.</p>
        ) : (
          <ul className="flex flex-col gap-1.5 text-[13px]">
            {diff.added.map((item) => (
              <li key={`a-${item}`} className="flex items-start gap-2">
                <Plus className="mt-0.5 size-3.5 shrink-0 text-good" aria-hidden />
                <span>
                  <span className="sr-only">Added: </span>
                  {item}
                </span>
              </li>
            ))}
            {diff.removed.map((item) => (
              <li key={`r-${item}`} className="flex items-start gap-2 text-muted-foreground">
                <Minus className="mt-0.5 size-3.5 shrink-0 text-critical" aria-hidden />
                <span className="line-through">
                  <span className="sr-only">Removed: </span>
                  {item}
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

export default async function CompareResumesPage({ searchParams }: PageProps<"/resumes/compare">) {
  const { supabase, user } = await requireSession();
  const query = z.object({ a: z.uuid(), b: z.uuid() }).safeParse(await searchParams);
  if (!query.success) notFound();
  const { data: versions, error } = await supabase
    .from("resume_versions")
    .select("id, label, created_at, profile, raw_text, parse_status")
    .eq("user_id", user.id)
    .in("id", [query.data.a, query.data.b]);
  if (error) throw new Error(`Could not load resumes: ${error.message}`);
  const older = versions.find((version) => version.id === query.data.a);
  const newer = versions.find((version) => version.id === query.data.b);
  if (!older || !newer) notFound();

  const same = older.id === newer.id;
  const diff = diffResumes({ profile: parseResumeProfile(older.profile), rawText: older.raw_text }, { profile: parseResumeProfile(newer.profile), rawText: newer.raw_text });

  return (
    <>
      <Link href="/resumes" className="mb-3 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-3" aria-hidden /> Resume Center
      </Link>
      <PageHeader
        title="Compare versions"
        description={`From "${older.label}" (${formatDate(older.created_at)}) to "${newer.label}" (${formatDate(newer.created_at)}). Length: ${diff.wordCount.before} → ${diff.wordCount.after} words.`}
      />
      {same ? (
        <p className="text-[13px] text-muted-foreground">You selected the same version twice. Go back and pick two different versions.</p>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          <DiffCard title="Skills" diff={diff.skills} />
          <DiffCard title="Certifications" diff={diff.certifications} />
          <DiffCard title="Projects" diff={diff.projects} />
          <DiffCard title="Work experience" diff={diff.experience} />
          <DiffCard title="Education" diff={diff.education} />
          <DiffCard title="Coursework" diff={diff.coursework} />
        </div>
      )}
    </>
  );
}

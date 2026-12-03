import { FileText, Star } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ResumeUpload } from "@/components/resumes/resume-upload";
import { VersionActions } from "@/components/resumes/version-actions";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label, Select } from "@/components/ui/input";
import { Meter, Table, Td, Th } from "@/components/ui/misc";
import { formatDate } from "@/lib/dates";
import { parseResumeAnalysis } from "@/lib/domain/schemas";
import { requireSession } from "@/server/auth";
import { isAiConfigured } from "@/server/ai/client";

export const metadata: Metadata = { title: "Resume Center" };

export default async function ResumesPage() {
  const { supabase, user } = await requireSession();
  const { data: versions, error } = await supabase
    .from("resume_versions")
    .select(
      "id, label, original_filename, file_size, is_primary, parse_status, parse_error, extraction_method, analysis, created_at, resume_skills(count)",
    )
    .eq("user_id", user.id)
    .order("created_at", { ascending: false });
  if (error) throw new Error(`Could not load resumes: ${error.message}`);
  const parsed = versions.filter((version) => version.parse_status === "parsed");

  return (
    <>
      <PageHeader
        title="Resume Center"
        description="Upload resume versions, review what was extracted, and choose which one internships are matched against."
      />

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Upload a resume</CardTitle>
            <CardDescription>
              {isAiConfigured()
                ? "Contents are extracted with the configured AI model, then you can correct anything it got wrong."
                : "No AI key is configured, so contents are extracted with keyword rules. Review the result and correct anything that is off."}
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <ResumeUpload />
        </CardContent>
      </Card>

      <Card className="mt-4">
        <CardHeader>
          <div>
            <CardTitle>Versions</CardTitle>
            <CardDescription>
              The primary version is the one used for match scores, the roadmap and the assistant.
            </CardDescription>
          </div>
        </CardHeader>
        {versions.length === 0 ? (
          <EmptyState
            icon={FileText}
            title="No resumes yet"
            description="Upload your current resume above. You can add newer versions later and compare them."
          />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Version</Th>
                <Th>Uploaded</Th>
                <Th>Status</Th>
                <Th>Skills found</Th>
                <Th>Completeness</Th>
                <Th>
                  <span className="sr-only">Actions</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {versions.map((version) => {
                const analysis = parseResumeAnalysis(version.analysis);
                return (
                  <tr key={version.id}>
                    <Td>
                      <Link href={`/resumes/${version.id}`} className="font-medium hover:underline">
                        {version.label}
                      </Link>
                      {version.is_primary ? (
                        <Badge tone="info" className="ml-2">
                          <Star aria-hidden /> Primary
                        </Badge>
                      ) : null}
                      <p className="text-muted-foreground mt-0.5 max-w-64 truncate text-xs">
                        {version.original_filename} · {(version.file_size / 1024).toFixed(0)} KB
                      </p>
                    </Td>
                    <Td className="whitespace-nowrap">{formatDate(version.created_at)}</Td>
                    <Td>
                      {version.parse_status === "parsed" ? (
                        <Badge tone="good">
                          Parsed{version.extraction_method === "heuristic" ? " (keyword rules)" : ""}
                        </Badge>
                      ) : version.parse_status === "failed" ? (
                        <Badge tone="critical" title={version.parse_error ?? undefined}>
                          Could not be read
                        </Badge>
                      ) : (
                        <Badge>Pending</Badge>
                      )}
                    </Td>
                    <Td className="tabular">
                      {version.parse_status === "parsed" ? (version.resume_skills[0]?.count ?? 0) : "–"}
                    </Td>
                    <Td>
                      {analysis ? (
                        <div className="flex items-center gap-2">
                          <span className="tabular w-8 text-xs">{analysis.completeness}%</span>
                          <Meter
                            value={analysis.completeness}
                            label={`Completeness of ${version.label}`}
                            className="w-16"
                          />
                        </div>
                      ) : (
                        "–"
                      )}
                    </Td>
                    <Td className="text-right">
                      <VersionActions
                        versionId={version.id}
                        label={version.label}
                        isPrimary={version.is_primary}
                        canBePrimary={version.parse_status === "parsed"}
                      />
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </Card>

      {parsed.length >= 2 ? (
        <Card className="mt-4">
          <CardHeader>
            <div>
              <CardTitle>Compare two versions</CardTitle>
              <CardDescription>
                See which skills, projects and experience were added or removed between versions.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <form action="/resumes/compare" method="get" className="flex flex-wrap items-end gap-3">
              <div className="flex min-w-48 flex-1 flex-col gap-1.5">
                <Label htmlFor="compare-a">Older version</Label>
                <Select id="compare-a" name="a" defaultValue={parsed[1]?.id}>
                  {parsed.map((version) => (
                    <option key={version.id} value={version.id}>
                      {version.label} ({formatDate(version.created_at)})
                    </option>
                  ))}
                </Select>
              </div>
              <div className="flex min-w-48 flex-1 flex-col gap-1.5">
                <Label htmlFor="compare-b">Newer version</Label>
                <Select id="compare-b" name="b" defaultValue={parsed[0]?.id}>
                  {parsed.map((version) => (
                    <option key={version.id} value={version.id}>
                      {version.label} ({formatDate(version.created_at)})
                    </option>
                  ))}
                </Select>
              </div>
              <Button type="submit">Compare</Button>
            </form>
          </CardContent>
        </Card>
      ) : null}
    </>
  );
}

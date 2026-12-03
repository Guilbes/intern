import { ArrowLeft, CircleAlert, CircleCheck, Download, Star } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ProfileEditor } from "@/components/resumes/profile-editor";
import { ReparseButton } from "@/components/resumes/reparse-button";
import { VersionActions } from "@/components/resumes/version-actions";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Meter } from "@/components/ui/misc";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatDate } from "@/lib/dates";
import type { Tone } from "@/lib/domain/enums";
import { parseResumeAnalysis, parseResumeProfile } from "@/lib/domain/schemas";
import { requireSession } from "@/server/auth";

export const metadata: Metadata = { title: "Resume version" };

const SEVERITY: Record<"high" | "medium" | "low", { tone: Tone; label: string }> = {
  high: { tone: "critical", label: "Important" },
  medium: { tone: "warning", label: "Recommended" },
  low: { tone: "neutral", label: "Minor" },
};

function ChipList({ title, items }: { title: string; items: string[] }) {
  return (
    <div>
      <h3 className="text-muted-foreground text-xs font-medium">{title}</h3>
      {items.length === 0 ? (
        <p className="text-subtle-foreground mt-1 text-[13px]">None found</p>
      ) : (
        <ul className="mt-1.5 flex flex-wrap gap-1.5">
          {items.map((item) => (
            <li key={item}>
              <Badge>{item}</Badge>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default async function ResumeVersionPage({ params }: PageProps<"/resumes/[id]">) {
  const { supabase, user } = await requireSession();
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) notFound();
  const { data: version, error } = await supabase
    .from("resume_versions")
    .select("*")
    .eq("id", id.data)
    .eq("user_id", user.id)
    .maybeSingle();
  if (error) throw new Error(`Could not load the resume: ${error.message}`);
  if (!version) notFound();

  const profile = parseResumeProfile(version.profile);
  const analysis = parseResumeAnalysis(version.analysis);
  const hasCorrections = JSON.stringify(version.profile) !== JSON.stringify(version.ai_extraction);

  return (
    <>
      <Link
        href="/resumes"
        className="text-muted-foreground hover:text-foreground mb-3 inline-flex items-center gap-1 text-xs"
      >
        <ArrowLeft className="size-3" aria-hidden /> Resume Center
      </Link>
      <PageHeader
        title={version.label}
        description={`${version.original_filename} · uploaded ${formatDate(version.created_at)}${version.extraction_method ? ` · extracted with ${version.extraction_method === "llm" ? "the AI model" : "keyword rules"}` : ""}${hasCorrections ? " · includes your corrections" : ""}`}
        actions={
          <>
            {version.is_primary ? (
              <Badge tone="info">
                <Star aria-hidden /> Primary
              </Badge>
            ) : null}
            <Button asChild>
              <a href={`/api/resumes/${version.id}/file`}>
                <Download aria-hidden /> Original file
              </a>
            </Button>
            <VersionActions
              versionId={version.id}
              label={version.label}
              isPrimary={version.is_primary}
              canBePrimary={version.parse_status === "parsed"}
              redirectAfterDelete
            />
          </>
        }
      />

      {version.parse_status !== "parsed" ? (
        <Card>
          <CardHeader>
            <div>
              <CardTitle>This file could not be read</CardTitle>
              <CardDescription>{version.parse_error ?? "Text extraction has not finished."}</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <ReparseButton versionId={version.id} />
          </CardContent>
        </Card>
      ) : (
        <Tabs defaultValue="analysis">
          <TabsList>
            <TabsTrigger value="analysis">Analysis report</TabsTrigger>
            <TabsTrigger value="extracted">Extracted data</TabsTrigger>
            <TabsTrigger value="edit">Correct extraction</TabsTrigger>
            <TabsTrigger value="text">Raw text</TabsTrigger>
          </TabsList>

          <TabsContent value="analysis">
            {analysis ? (
              <div className="grid gap-4 lg:grid-cols-3">
                <Card>
                  <CardHeader>
                    <CardTitle>Completeness</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="tabular text-3xl font-semibold tracking-tight">{analysis.completeness}%</p>
                    <Meter
                      value={analysis.completeness}
                      label="Resume completeness"
                      className="mt-2"
                      tone={
                        analysis.completeness >= 75
                          ? "good"
                          : analysis.completeness >= 50
                            ? "warning"
                            : "critical"
                      }
                    />
                    <dl className="mt-4 grid grid-cols-2 gap-3 text-[13px]">
                      <div>
                        <dt className="text-muted-foreground text-xs">Words</dt>
                        <dd className="tabular font-medium">{analysis.stats.wordCount}</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground text-xs">Skills listed</dt>
                        <dd className="tabular font-medium">{analysis.stats.skillCount}</dd>
                      </div>
                      <div className="col-span-2">
                        <dt className="text-muted-foreground text-xs">Bullets with a measurable result</dt>
                        <dd className="tabular font-medium">
                          {analysis.stats.quantifiedBullets} of {analysis.stats.totalBullets}
                        </dd>
                      </div>
                    </dl>
                    <p className="text-muted-foreground mt-4 text-xs">
                      Completeness measures whether expected sections are present. It is not a judgement of
                      quality.
                    </p>
                  </CardContent>
                </Card>
                <Card className="lg:col-span-2">
                  <CardHeader>
                    <div>
                      <CardTitle>Missing or weak areas</CardTitle>
                      <CardDescription>Based only on what could be read from this version.</CardDescription>
                    </div>
                  </CardHeader>
                  <CardContent>
                    {analysis.missing.length === 0 ? (
                      <p className="flex items-center gap-2 text-[13px]">
                        <CircleCheck className="text-good size-4" aria-hidden /> Nothing important is missing.
                      </p>
                    ) : (
                      <ul className="flex flex-col gap-2.5">
                        {analysis.missing.map((item) => (
                          <li
                            key={`${item.area}-${item.detail}`}
                            className="flex items-start gap-3 text-[13px]"
                          >
                            <Badge tone={SEVERITY[item.severity].tone} className="mt-0.5 w-24 justify-center">
                              <CircleAlert aria-hidden /> {SEVERITY[item.severity].label}
                            </Badge>
                            <span>
                              <span className="font-medium">{item.area}:</span> {item.detail}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </CardContent>
                </Card>
                <Card className="lg:col-span-2">
                  <CardHeader>
                    <CardTitle>Recommendations</CardTitle>
                  </CardHeader>
                  <CardContent>
                    {analysis.recommendations.length === 0 ? (
                      <p className="text-muted-foreground text-[13px]">No changes recommended right now.</p>
                    ) : (
                      <ol className="flex list-decimal flex-col gap-2 pl-5 text-[13px]">
                        {analysis.recommendations.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ol>
                    )}
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader>
                    <CardTitle>Strengths</CardTitle>
                  </CardHeader>
                  <CardContent>
                    {analysis.strengths.length === 0 ? (
                      <p className="text-muted-foreground text-[13px]">None identified yet.</p>
                    ) : (
                      <ul className="flex flex-col gap-2 text-[13px]">
                        {analysis.strengths.map((item) => (
                          <li key={item} className="flex gap-2">
                            <CircleCheck className="text-good mt-0.5 size-4 shrink-0" aria-hidden /> {item}
                          </li>
                        ))}
                      </ul>
                    )}
                  </CardContent>
                </Card>
              </div>
            ) : (
              <p className="text-muted-foreground text-[13px]">
                No analysis is stored for this version. Use &quot;Correct extraction&quot; and save to
                generate one.
              </p>
            )}
          </TabsContent>

          <TabsContent value="extracted">
            <div className="grid gap-4 lg:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle>Skills</CardTitle>
                </CardHeader>
                <CardContent className="flex flex-col gap-4">
                  <ChipList title="Technical skills" items={profile.technicalSkills} />
                  <ChipList title="Programming languages" items={profile.programmingLanguages} />
                  <ChipList title="Operating systems" items={profile.operatingSystems} />
                  <ChipList title="Software tools" items={profile.tools} />
                  <ChipList title="Certifications" items={profile.certifications.map((c) => c.name)} />
                  <ChipList title="Relevant coursework" items={profile.coursework} />
                </CardContent>
              </Card>
              <div className="flex flex-col gap-4">
                <Card>
                  <CardHeader>
                    <CardTitle>Education</CardTitle>
                  </CardHeader>
                  <CardContent className="flex flex-col gap-3 text-[13px]">
                    {profile.education.length === 0 ? (
                      <p className="text-subtle-foreground">None found</p>
                    ) : null}
                    {profile.education.map((item, index) => (
                      <div key={index}>
                        <p className="font-medium">{item.institution}</p>
                        <p className="text-muted-foreground">
                          {[item.degree, item.field, item.graduationDate, item.gpa ? `GPA ${item.gpa}` : null]
                            .filter(Boolean)
                            .join(" · ") || "No details found"}
                        </p>
                      </div>
                    ))}
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader>
                    <CardTitle>Work experience</CardTitle>
                  </CardHeader>
                  <CardContent className="flex flex-col gap-3 text-[13px]">
                    {profile.experience.length === 0 ? (
                      <p className="text-subtle-foreground">None found</p>
                    ) : null}
                    {profile.experience.map((item, index) => (
                      <div key={index}>
                        <p className="font-medium">
                          {item.title}
                          {item.organization ? `, ${item.organization}` : ""}
                        </p>
                        <p className="text-muted-foreground text-xs">
                          {[item.startDate, item.endDate].filter(Boolean).join(" – ") || "Dates not found"}
                        </p>
                        {item.highlights.length > 0 ? (
                          <ul className="text-muted-foreground mt-1 list-disc pl-5">
                            {item.highlights.map((highlight) => (
                              <li key={highlight}>{highlight}</li>
                            ))}
                          </ul>
                        ) : null}
                      </div>
                    ))}
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader>
                    <CardTitle>Projects</CardTitle>
                  </CardHeader>
                  <CardContent className="flex flex-col gap-3 text-[13px]">
                    {profile.projects.length === 0 ? (
                      <p className="text-subtle-foreground">None found</p>
                    ) : null}
                    {profile.projects.map((item, index) => (
                      <div key={index}>
                        <p className="font-medium">{item.name}</p>
                        {item.description ? (
                          <p className="text-muted-foreground">{item.description}</p>
                        ) : null}
                        {item.technologies.length > 0 ? (
                          <p className="text-muted-foreground mt-0.5 text-xs">
                            {item.technologies.join(", ")}
                          </p>
                        ) : null}
                      </div>
                    ))}
                  </CardContent>
                </Card>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="edit">
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Correct the extracted data</CardTitle>
                  <CardDescription>
                    Fix anything that was read incorrectly. The original extraction is kept, so you can
                    restore it at any time.
                  </CardDescription>
                </div>
              </CardHeader>
              <CardContent className="pb-0">
                <ProfileEditor
                  key={version.updated_at}
                  versionId={version.id}
                  initial={profile}
                  hasCorrections={hasCorrections}
                />
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="text">
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Text read from the file</CardTitle>
                  <CardDescription>
                    This is exactly what was extracted and what all analysis is based on.
                  </CardDescription>
                </div>
              </CardHeader>
              <CardContent>
                <pre className="bg-muted max-h-[32rem] overflow-auto rounded-md p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap">
                  {version.raw_text}
                </pre>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      )}
    </>
  );
}

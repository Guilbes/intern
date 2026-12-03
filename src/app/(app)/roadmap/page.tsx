import { ArrowRight, Check, Map as MapIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { TrendChart } from "@/components/charts/trend-chart";
import { CertificationsPanel } from "@/components/roadmap/certifications-panel";
import { GoalsPanel } from "@/components/roadmap/goals-panel";
import { SkillEditor } from "@/components/roadmap/skill-editor";
import { EmptyState } from "@/components/shared/empty-state";
import { ExternalLink } from "@/components/shared/external-link";
import { PageHeader } from "@/components/shared/page-header";
import { StatTile } from "@/components/shared/stat-tile";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Meter, Table, Td, Th } from "@/components/ui/misc";
import { formatDate, toIsoDate } from "@/lib/dates";
import {
  PROFICIENCY_LABELS,
  SKILL_CATEGORIES,
  SKILL_CATEGORY_LABELS,
  SKILL_STATUS_LABELS,
  type Tone,
} from "@/lib/domain/enums";
import { requireSession } from "@/server/auth";
import { recommendationReason, type Importance, type RoadmapSkill } from "@/server/roadmap/priorities";
import { getRoadmap } from "@/server/roadmap/service";

export const metadata: Metadata = { title: "My Career Roadmap" };

const IMPORTANCE: Record<Importance, { label: string; tone: Tone }> = {
  high: { label: "High", tone: "critical" },
  medium: { label: "Medium", tone: "warning" },
  low: { label: "Low", tone: "neutral" },
  none: { label: "Not requested", tone: "neutral" },
};
const DIFFICULTY = { beginner: "Beginner", intermediate: "Intermediate", advanced: "Advanced" } as const;

function SkillTable({ skills }: { skills: RoadmapSkill[] }) {
  return (
    <Table>
      <thead>
        <tr>
          <Th>Skill</Th>
          <Th>Internships requesting it</Th>
          <Th>Importance</Th>
          <Th>Difficulty</Th>
          <Th>Your level</Th>
          <Th>Learn</Th>
          <Th>
            <span className="sr-only">Update</span>
          </Th>
        </tr>
      </thead>
      <tbody>
        {skills.map((skill) => (
          <tr key={skill.id}>
            <Td className="max-w-64">
              <span className="font-medium">{skill.name}</span>
              <div className="mt-1 flex flex-wrap gap-1">
                {skill.onResume ? (
                  <Badge tone="good">
                    <Check aria-hidden /> On your resume
                  </Badge>
                ) : null}
                {skill.status !== "not_started" ? (
                  <Badge tone={skill.status === "completed" ? "good" : "info"}>
                    {SKILL_STATUS_LABELS[skill.status]}
                  </Badge>
                ) : null}
              </div>
              {skill.linkedProjects.length > 0 ? (
                <p className="text-muted-foreground mt-1 truncate text-xs">
                  Projects: {skill.linkedProjects.join(", ")}
                </p>
              ) : null}
            </Td>
            <Td>
              {skill.listingCount > 0 ? (
                <Link
                  href={`/internships?skill=${skill.slug}`}
                  className="tabular text-accent font-medium hover:underline"
                >
                  {skill.listingCount}
                </Link>
              ) : (
                <span className="tabular text-muted-foreground">0</span>
              )}
              {skill.listingCount > 0 ? (
                <span className="text-muted-foreground block text-xs">
                  {skill.requiredCount} required · {skill.preferredCount} preferred
                </span>
              ) : null}
            </Td>
            <Td>
              <Badge tone={IMPORTANCE[skill.importance].tone}>{IMPORTANCE[skill.importance].label}</Badge>
            </Td>
            <Td className="text-muted-foreground">{DIFFICULTY[skill.difficulty]}</Td>
            <Td>
              <span className="text-xs">{PROFICIENCY_LABELS[skill.proficiency] ?? "Not started"}</span>
              <Meter
                value={skill.proficiency}
                max={4}
                label={`${skill.name} proficiency`}
                className="mt-1 w-20"
                tone={skill.status === "completed" ? "good" : "series"}
              />
            </Td>
            <Td className="max-w-52 text-xs">
              {skill.resources.length === 0 ? (
                <span className="text-muted-foreground">No resource listed</span>
              ) : (
                <ul className="flex flex-col gap-0.5">
                  {skill.resources.slice(0, 2).map((resource) => (
                    <li key={resource.url}>
                      <ExternalLink href={resource.url}>{resource.title}</ExternalLink>
                    </li>
                  ))}
                </ul>
              )}
            </Td>
            <Td className="text-right">
              <SkillEditor
                skill={{
                  id: skill.id,
                  name: skill.name,
                  status: skill.status,
                  proficiency: skill.proficiency,
                  notes: skill.notes,
                  linkedProjects: skill.linkedProjects,
                }}
              />
            </Td>
          </tr>
        ))}
      </tbody>
    </Table>
  );
}

export default async function RoadmapPage({ searchParams }: PageProps<"/roadmap">) {
  const { supabase, user } = await requireSession();
  const showAll = (await searchParams).all === "1";
  const [roadmap, goalsResult, certificationsResult, snapshotsResult] = await Promise.all([
    getRoadmap(supabase, user.id),
    supabase
      .from("learning_goals")
      .select("id, title, target_date, status, progress, notes, skills(name)")
      .eq("user_id", user.id)
      .order("status")
      .order("target_date", { ascending: true, nullsFirst: false }),
    supabase
      .from("user_certifications")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("progress_snapshots")
      .select("*")
      .eq("user_id", user.id)
      .order("week_start", { ascending: false })
      .limit(12),
  ]);
  for (const result of [goalsResult, certificationsResult, snapshotsResult])
    if (result.error) throw new Error(`Could not load roadmap: ${result.error.message}`);

  const today = toIsoDate(new Date());
  const goals = (goalsResult.data ?? []).map((goal) => ({
    id: goal.id,
    title: goal.title,
    targetDate: goal.target_date,
    status: goal.status,
    progress: goal.progress,
    notes: goal.notes,
    skillName: goal.skills?.name ?? null,
    overdue: goal.status === "active" && goal.target_date !== null && goal.target_date < today,
  }));
  const certifications = (certificationsResult.data ?? []).map((row) => ({
    id: row.id,
    name: row.name,
    issuer: row.issuer,
    status: row.status,
    targetDate: row.target_date,
    earnedAt: row.earned_at,
    credentialUrl: row.credential_url,
  }));
  const snapshots = [...(snapshotsResult.data ?? [])].reverse();
  const weekLabel = (week: string) => formatDate(week).replace(/, \d{4}$/, "");

  // Only skills that real listings ask for, or that the user is already working on, are shown by default.
  const relevant = roadmap.skills.filter(
    (skill) => showAll || skill.listingCount > 0 || skill.onResume || skill.status !== "not_started",
  );
  const byCategory = SKILL_CATEGORIES.map((category) => ({
    category,
    skills: relevant
      .filter((skill) => skill.category === category)
      .sort((a, b) => b.listingCount - a.listingCount || a.name.localeCompare(b.name)),
  })).filter((group) => group.skills.length > 0);
  const requested = roadmap.skills.filter((skill) => skill.listingCount > 0);
  const covered = requested.filter((skill) => skill.onResume || skill.status === "completed").length;

  return (
    <>
      <PageHeader
        title="My Career Roadmap"
        description={`Skills ranked by how often the ${roadmap.totalListings} active internships in your categories ask for them, next to where you stand today.`}
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          label="Requested skills you have"
          value={requested.length > 0 ? `${covered} of ${requested.length}` : "–"}
          context={requested.length > 0 ? "On your resume or completed here" : "No listings to analyze yet"}
        />
        <StatTile
          label="Skills you are learning"
          value={roadmap.skills.filter((skill) => skill.status === "learning").length}
        />
        <StatTile
          label="Goals completed"
          value={goals.filter((goal) => goal.status === "completed").length}
          context={`${goals.filter((goal) => goal.status === "active").length} active`}
        />
        <StatTile
          label="Certifications earned"
          value={certifications.filter((certification) => certification.status === "earned").length}
          context={`${certifications.filter((certification) => certification.status !== "earned").length} planned or in progress`}
        />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>What to learn next</CardTitle>
              <CardDescription>
                Ranked by demand in real listings, weighted toward required skills and skills that are quicker
                to pick up. Skills nobody asks for are never recommended.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            {roadmap.totalListings === 0 ? (
              <p className="text-muted-foreground text-[13px]">
                There are no active listings to analyze yet. Run the{" "}
                <Link href="/research" className="underline underline-offset-2">
                  research agent
                </Link>{" "}
                first.
              </p>
            ) : roadmap.recommended.length === 0 ? (
              <p className="text-muted-foreground text-[13px]">
                {roadmap.hasResume
                  ? "Your resume already covers every skill these listings ask for."
                  : "Upload a resume so recommendations can skip skills you already have."}
              </p>
            ) : (
              <ol className="flex flex-col gap-3">
                {roadmap.recommended.map((skill, index) => (
                  <li key={skill.id} className="flex gap-3">
                    <span className="tabular border-border-strong text-muted-foreground mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border text-[11px] font-medium">
                      {index + 1}
                    </span>
                    <div className="min-w-0 text-[13px]">
                      <p className="font-medium">
                        {skill.name}{" "}
                        <span className="text-muted-foreground font-normal">
                          · {SKILL_CATEGORY_LABELS[skill.category]}
                        </span>
                      </p>
                      <p className="text-muted-foreground text-xs">
                        {recommendationReason(skill, roadmap.totalListings)}
                      </p>
                      <Link
                        href={`/internships?skill=${skill.slug}`}
                        className="text-accent mt-0.5 inline-flex items-center gap-1 text-xs font-medium hover:underline"
                      >
                        See the internships <ArrowRight className="size-3" aria-hidden />
                      </Link>
                    </div>
                  </li>
                ))}
              </ol>
            )}
            {!roadmap.hasResume && roadmap.totalListings > 0 ? (
              <p className="text-muted-foreground mt-3 text-xs">
                No primary resume yet, so nothing is counted as already known.{" "}
                <Link href="/resumes" className="underline underline-offset-2">
                  Upload one
                </Link>
                .
              </p>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Your progress over time</CardTitle>
              <CardDescription>
                Recorded once a week from your matches, skills and applications.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="grid gap-5 sm:grid-cols-2">
            <TrendChart
              title="Average match score"
              max={100}
              points={snapshots.map((row) => ({
                label: weekLabel(row.week_start),
                value: row.average_match_score,
              }))}
            />
            <TrendChart
              title="Listings you qualify for"
              points={snapshots.map((row) => ({
                label: weekLabel(row.week_start),
                value: row.qualified_listings,
              }))}
            />
            <TrendChart
              title="Skills completed"
              points={snapshots.map((row) => ({
                label: weekLabel(row.week_start),
                value: row.skills_completed,
              }))}
            />
            <TrendChart
              title="Applications submitted"
              points={snapshots.map((row) => ({
                label: weekLabel(row.week_start),
                value: row.applications_submitted,
              }))}
            />
          </CardContent>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Learning goals</CardTitle>
          </CardHeader>
          <CardContent>
            <GoalsPanel
              goals={goals}
              skills={roadmap.skills.map((skill) => ({ id: skill.id, name: skill.name }))}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Certifications</CardTitle>
          </CardHeader>
          <CardContent>
            <CertificationsPanel certifications={certifications} />
          </CardContent>
        </Card>
      </div>

      <div className="mt-6 mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-[15px] font-semibold">Skills by category</h2>
          <p className="text-muted-foreground text-[13px]">
            {showAll
              ? "Showing the full skill catalog."
              : "Showing skills that active listings request, plus any you have or are working on."}
          </p>
        </div>
        <Button asChild size="sm">
          <Link href={showAll ? "/roadmap" : "/roadmap?all=1"}>
            {showAll ? "Show relevant skills only" : "Show full catalog"}
          </Link>
        </Button>
      </div>
      {byCategory.length === 0 ? (
        <Card>
          <EmptyState
            icon={MapIcon}
            title="No skills to show yet"
            description="Skills appear here once internships have been collected or a resume has been uploaded."
            action={
              <Button asChild>
                <Link href="/research">Open Research Agent</Link>
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="flex flex-col gap-4">
          {byCategory.map((group) => (
            <Card key={group.category}>
              <CardHeader>
                <CardTitle>{SKILL_CATEGORY_LABELS[group.category]}</CardTitle>
                <span className="text-muted-foreground text-xs">
                  {group.skills.filter((skill) => skill.onResume || skill.status === "completed").length} of{" "}
                  {group.skills.length} covered
                </span>
              </CardHeader>
              <SkillTable skills={group.skills} />
            </Card>
          ))}
        </div>
      )}
    </>
  );
}

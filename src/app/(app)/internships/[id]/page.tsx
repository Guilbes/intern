import { ArrowLeft, Bot } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ListingActions } from "@/components/listings/listing-actions";
import { MatchPanel } from "@/components/listings/match-panel";
import {
  EvidenceList,
  ScoreBreakdown,
  VerificationHistory,
  VerificationProfile,
} from "@/components/listings/verification-panel";
import { ExternalLink, hostOf, safeExternalUrl } from "@/components/shared/external-link";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDate } from "@/lib/dates";
import { ARRANGEMENT_LABELS, CATEGORY_LABELS } from "@/lib/domain/enums";
import { skillDisplayName, skillKey } from "@/lib/skills/match";
import { SKILLS_BY_SLUG } from "@/lib/skills/taxonomy";
import { requireSession } from "@/server/auth";
import { getListingDetail } from "@/server/listings/queries";

export const metadata: Metadata = { title: "Internship" };

const EDUCATION_LABELS = {
  high_school: "High school",
  associate: "Associate degree",
  bachelor: "Bachelor's degree",
  master: "Master's degree",
  doctorate: "Doctorate",
} as const;

/** Requirements are stored as skill keys where the skill is known; show the readable name. */
const skillLabel = (value: string) =>
  SKILLS_BY_SLUG.get(value)?.name ?? skillDisplayName(skillKey(value), value);

function tri(value: boolean | null, yes: string, no: string): string | null {
  return value === null ? null : value ? yes : no;
}

export default async function InternshipPage({ params }: PageProps<"/internships/[id]">) {
  const { supabase, user } = await requireSession();
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) notFound();
  const detail = await getListingDetail(supabase, user.id, id.data);
  if (!detail) notFound();
  const { listing, requirements } = detail;
  const applyUrl = safeExternalUrl(listing.official_url ?? listing.apply_url);
  const inactive = listing.status !== "active";
  const eligibility = [
    requirements.educationLevel
      ? `Education: ${EDUCATION_LABELS[requirements.educationLevel]}${requirements.educationFields.length ? ` in ${requirements.educationFields.join(", ")}` : ""}`
      : null,
    tri(requirements.enrollmentRequired, "Must be currently enrolled", "Enrollment not required"),
    requirements.minExperienceYears !== null
      ? `Experience: ${requirements.minExperienceYears}+ year${requirements.minExperienceYears === 1 ? "" : "s"}`
      : null,
    tri(requirements.citizenshipRequired, "U.S. citizenship required", "Citizenship not required"),
    tri(requirements.sponsorshipAvailable, "Visa sponsorship available", "No visa sponsorship"),
    tri(requirements.clearanceRequired, "Security clearance required", "No clearance required"),
  ].filter((item): item is string => item !== null);

  return (
    <>
      <Link
        href="/internships"
        className="text-muted-foreground hover:text-foreground mb-3 inline-flex items-center gap-1 text-xs"
      >
        <ArrowLeft className="size-3" aria-hidden /> Find Internships
      </Link>
      <PageHeader
        title={listing.title}
        description={[
          listing.company_name,
          CATEGORY_LABELS[listing.category],
          listing.location,
          listing.arrangement !== "unknown" &&
          listing.location?.trim().toLowerCase() !== ARRANGEMENT_LABELS[listing.arrangement].toLowerCase()
            ? ARRANGEMENT_LABELS[listing.arrangement]
            : null,
          listing.compensation,
        ]
          .filter(Boolean)
          .join(" · ")}
        actions={
          <>
            <ListingActions
              listingId={listing.id}
              applicationId={detail.application?.id ?? null}
              dismissed={detail.dismissed}
            />
            <Button asChild variant="ghost">
              <Link href={`/assistant?listing=${listing.id}`}>
                <Bot aria-hidden /> Ask the assistant
              </Link>
            </Button>
            {applyUrl && !inactive ? (
              <Button asChild variant="primary">
                <a href={applyUrl} target="_blank" rel="noopener noreferrer nofollow">
                  Open posting on {hostOf(applyUrl)}
                </a>
              </Button>
            ) : null}
          </>
        }
      />

      {inactive ? (
        <p
          className="border-border bg-critical-surface text-critical mb-4 rounded-md border px-3 py-2 text-[13px]"
          role="status"
        >
          This listing is{" "}
          {listing.status === "expired"
            ? "past its deadline"
            : listing.status === "unreachable"
              ? "no longer reachable"
              : "closed"}
          {listing.closed_at ? ` (since ${formatDate(listing.closed_at)})` : ""} and is kept for your records
          only.
        </p>
      ) : null}
      <p className="text-muted-foreground mb-4 text-xs">
        Applying always happens on the employer&apos;s own site. This app never submits applications or
        contacts employers for you.
        {listing.deadline ? ` Stated deadline: ${formatDate(listing.deadline)}.` : ""}
      </p>

      <div className="grid gap-4 xl:grid-cols-2">
        <div className="flex flex-col gap-4">
          <VerificationProfile detail={detail} />
          <EvidenceList detail={detail} />
          <VerificationHistory detail={detail} />
        </div>
        <div className="flex flex-col gap-4">
          <MatchPanel
            match={detail.match}
            caution={
              inactive
                ? "This posting is no longer open, so the match is shown for reference only."
                : listing.verification_tier === "stale_or_suspicious"
                  ? "This posting is flagged as potentially stale or suspicious. The match only compares your resume with what the posting says; it is not a reason to apply. Read the warning signs first."
                  : null
            }
          />
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Stated requirements</CardTitle>
                <CardDescription>
                  Extracted from the posting{" "}
                  {listing.requirements_method === "llm" ? "by the AI model" : "with keyword rules"}. Check
                  the original posting before applying.
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="flex flex-col gap-4 text-[13px]">
              {(
                [
                  ["Required skills", requirements.requiredSkills.map(skillLabel)],
                  ["Preferred skills", requirements.preferredSkills.map(skillLabel)],
                  ["Required certifications", requirements.requiredCertifications.map(skillLabel)],
                  ["Preferred certifications", requirements.preferredCertifications.map(skillLabel)],
                  ["Coursework", requirements.coursework],
                  ["Eligibility", eligibility],
                ] as const
              ).map(([title, items]) =>
                items.length > 0 ? (
                  <div key={title}>
                    <h3 className="text-muted-foreground text-xs font-medium">{title}</h3>
                    <ul className="mt-1.5 flex flex-wrap gap-1.5">
                      {items.map((item) => (
                        <li key={item}>
                          <Badge>{item}</Badge>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null,
              )}
              {requirements.requiredSkills.length +
                requirements.preferredSkills.length +
                eligibility.length ===
              0 ? (
                <p className="text-muted-foreground">
                  No specific requirements could be extracted from this posting.
                </p>
              ) : null}
              {listing.description ? (
                <details>
                  <summary className="cursor-pointer text-[13px] font-medium">
                    Posting text as collected
                  </summary>
                  <p className="bg-muted mt-2 max-h-96 overflow-auto rounded-md p-3 text-xs leading-relaxed whitespace-pre-wrap">
                    {listing.description.slice(0, 12_000)}
                  </p>
                </details>
              ) : null}
            </CardContent>
          </Card>
          <ScoreBreakdown detail={detail} />
          {detail.sources.length > 0 ? (
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Where this posting was seen</CardTitle>
                  <CardDescription>
                    Copies of the same internship on different sites are merged into this one entry.
                  </CardDescription>
                </div>
              </CardHeader>
              <CardContent>
                <ul className="flex flex-col gap-2 text-[13px]">
                  {detail.sources.map((source) => (
                    <li
                      key={source.source_url}
                      className="flex flex-wrap items-baseline justify-between gap-x-3"
                    >
                      <ExternalLink href={source.source_url}>{source.source_name}</ExternalLink>
                      <span className="text-muted-foreground text-xs">
                        first seen {formatDate(source.first_seen_at)}, last seen{" "}
                        {formatDate(source.last_seen_at)}
                      </span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          ) : null}
        </div>
      </div>
    </>
  );
}

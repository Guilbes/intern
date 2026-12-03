import Link from "next/link";
import type { ReactNode } from "react";
import { ExternalLink } from "@/components/shared/external-link";
import { StatTile } from "@/components/shared/stat-tile";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { ReportListing, WeeklyReport } from "@/lib/domain/schemas";

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>{title}</CardTitle>
          <CardDescription>{description}</CardDescription>
        </div>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

const Empty = ({ children }: { children: ReactNode }) => (
  <p className="text-muted-foreground text-[13px]">{children}</p>
);

function ListingList({ listings, empty }: { listings: ReportListing[]; empty: string }) {
  if (listings.length === 0) return <Empty>{empty}</Empty>;
  return (
    <ul className="divide-border divide-y">
      {listings.map((listing) => (
        <li key={listing.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 py-2.5">
          <div className="min-w-0 flex-1 basis-64">
            <Link href={`/internships/${listing.id}`} className="text-[13px] font-medium hover:underline">
              {listing.title}
            </Link>
            <p className="text-muted-foreground text-xs">
              {listing.company} · {listing.category}
            </p>
            <p className="text-muted-foreground mt-0.5 text-xs">{listing.reason}</p>
          </div>
          <div className="flex max-w-full flex-wrap items-center gap-1.5 text-xs">
            <Badge>{listing.tier}</Badge>
            <span className="tabular text-muted-foreground">
              Verification {listing.verificationScore}/100
            </span>
            <span className="tabular text-muted-foreground">
              {listing.matchScore === null ? "No match score" : `Match ${listing.matchScore}/100`}
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}

/** The seven sections of a weekly report. Everything shown was stored when the report was generated. */
export function ReportView({ report }: { report: WeeklyReport }) {
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <StatTile label="New this week" value={report.totals.newListings} />
        <StatTile label="Active listings" value={report.totals.activeListings} />
        <StatTile label="Verified listings" value={report.totals.verifiedListings} />
        <StatTile label="Strong matches" value={report.totals.matchingListings} />
        <StatTile label="Closed this week" value={report.totals.expiredThisWeek} />
      </div>

      {report.notes.length > 0 ? (
        <ul className="border-border bg-warning-surface text-warning flex flex-col gap-1 rounded-md border px-4 py-3 text-[13px]">
          {report.notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      ) : null}

      <Section
        title="New internships discovered"
        description="Listings first seen in the seven days before this report, highest verification score first."
      >
        <ListingList
          listings={report.newInternships}
          empty="No new in-scope internships were discovered this week."
        />
      </Section>
      <Section
        title="Best verified opportunities"
        description="Active listings in the two verified tiers. Verified means the posting was confirmed open, not that an offer is likely."
      >
        <ListingList listings={report.bestVerified} empty="No listing reached a verified tier this week." />
      </Section>
      <Section
        title="Best resume matches"
        description="Highest match scores against your primary resume, excluding listings flagged as stale or suspicious."
      >
        <ListingList
          listings={report.bestMatches}
          empty="No match scores were available. Upload a resume and run the research agent."
        />
      </Section>
      <Section
        title="Companies with strong hiring evidence"
        description="Medium- or high-confidence evidence collected in the last 60 days. Evidence of recruiting is not proof that a specific listing led to a hire."
      >
        {report.companiesWithEvidence.length === 0 ? (
          <Empty>
            No medium- or high-confidence hiring evidence was found. It is unavailable, which is different
            from companies not hiring.
          </Empty>
        ) : (
          <ul className="divide-border divide-y">
            {report.companiesWithEvidence.map((company) => (
              <li key={company.company} className="py-2.5 text-[13px]">
                <p className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{company.company}</span>
                  <Badge tone={company.confidence === "high" ? "good" : "info"}>
                    {company.confidence} confidence
                  </Badge>
                  <span className="tabular text-muted-foreground text-xs">
                    {company.evidenceCount} evidence {company.evidenceCount === 1 ? "record" : "records"}
                  </span>
                </p>
                <p className="text-muted-foreground mt-0.5">{company.strongest}</p>
                <ExternalLink href={company.sourceUrl} className="text-xs">
                  View source
                </ExternalLink>
              </li>
            ))}
          </ul>
        )}
      </Section>
      <div className="grid gap-4 lg:grid-cols-2 [&>*]:min-w-0">
        <Section
          title="Most requested skills"
          description="How many active listings in your categories ask for each skill."
        >
          {report.topSkills.length === 0 ? (
            <Empty>No active listings to analyze.</Empty>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {report.topSkills.map((skill) => (
                <li key={skill.slug} className="flex items-center justify-between gap-3 text-[13px]">
                  <Link
                    href={`/internships?skill=${skill.slug}`}
                    className="min-w-0 truncate hover:underline"
                  >
                    {skill.name}
                  </Link>
                  <span className="flex shrink-0 items-center gap-2">
                    <Badge tone={skill.haveIt ? "good" : "neutral"}>
                      {skill.haveIt ? "You have it" : "Not on your resume"}
                    </Badge>
                    <span className="tabular text-muted-foreground w-16 text-right text-xs">
                      {skill.listingCount} {skill.listingCount === 1 ? "listing" : "listings"}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Section>
        <Section
          title="Skills to learn next"
          description="Requested skills you do not have yet, ranked by demand and how quickly they can be picked up."
        >
          {report.recommendedSkills.length === 0 ? (
            <Empty>
              Nothing to recommend: either no listings were analyzed or you already cover what they request.
            </Empty>
          ) : (
            <ul className="flex flex-col gap-2">
              {report.recommendedSkills.map((skill) => (
                <li key={skill.slug} className="text-[13px]">
                  <span className="font-medium">{skill.name}</span>
                  <span className="text-muted-foreground block text-xs">{skill.reason}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-xs">
            <Link href="/roadmap" className="text-accent hover:underline">
              Open My Career Roadmap
            </Link>
          </p>
        </Section>
      </div>
      <Section
        title="Applications recommended for this week"
        description="Verified listings close to or above your strong-match threshold that you have not applied to. You submit applications yourself; this app never does."
      >
        <ListingList
          listings={report.applyNext}
          empty="No listing is currently both verified and a close match. Review your best matches above and check their verification details."
        />
      </Section>
    </div>
  );
}

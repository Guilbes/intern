import { Search } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { ScoreMeter } from "@/components/shared/score";
import { VerificationBadge } from "@/components/shared/verification-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/input";
import { Table, Td, Th } from "@/components/ui/misc";
import { formatDate, relativeDays } from "@/lib/dates";
import {
  APPLICATION_STATUS_LABELS,
  ARRANGEMENT_LABELS,
  CATEGORY_LABELS,
  INTERNSHIP_CATEGORIES,
  TIER_META,
  VERIFICATION_TIERS,
  WORK_ARRANGEMENTS,
} from "@/lib/domain/enums";
import { SKILL_TAXONOMY } from "@/lib/skills/taxonomy";
import { cn } from "@/lib/utils";
import { requireSession } from "@/server/auth";
import {
  listListings,
  listingFiltersSchema,
  PAGE_SIZE,
  type ListingFilters,
} from "@/server/listings/queries";

export const metadata: Metadata = { title: "Find Internships" };

const SORT_LABELS: Record<ListingFilters["sort"], string> = {
  verification: "Best verified",
  match: "Best match for my resume",
  newest: "Newest first",
  deadline: "Deadline soonest",
};

function pageHref(filters: ListingFilters, page: number): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries({ ...filters, page })) {
    if (
      value !== undefined &&
      value !== "" &&
      !(key === "page" && value === 1) &&
      !(key === "show" && value === "active") &&
      !(key === "sort" && value === "verification")
    ) {
      params.set(key, String(value));
    }
  }
  const query = params.toString();
  return query ? `/internships?${query}` : "/internships";
}

type ListingRow = Awaited<ReturnType<typeof listListings>>["rows"][number];

/** "Columbus, OH · Hybrid", without repeating "Remote · Remote". */
function placeOf(listing: ListingRow): string {
  const arrangement = listing.arrangement !== "unknown" ? ARRANGEMENT_LABELS[listing.arrangement] : null;
  const location = listing.location?.trim() || null;
  if (location && arrangement && location.toLowerCase() !== arrangement.toLowerCase()) {
    return `${location} · ${arrangement}`;
  }
  return location ?? arrangement ?? "Location not stated";
}

function ListingBadges({ listing, className }: { listing: ListingRow; className?: string }) {
  const closed = listing.status !== "active";
  if (!closed && !listing.applicationStatus && listing.repost_count === 0 && !listing.deadline) return null;
  return (
    <div className={cn("flex flex-wrap gap-1", className)}>
      {closed ? (
        <Badge tone="critical">
          {listing.status === "unreachable"
            ? "Unreachable"
            : listing.status === "expired"
              ? "Expired"
              : "Closed"}
        </Badge>
      ) : null}
      {listing.applicationStatus ? (
        <Badge tone="info">{APPLICATION_STATUS_LABELS[listing.applicationStatus]}</Badge>
      ) : null}
      {listing.repost_count > 0 ? <Badge tone="warning">Reposted {listing.repost_count}×</Badge> : null}
      {listing.deadline ? <Badge>Deadline {formatDate(listing.deadline)}</Badge> : null}
    </div>
  );
}

export default async function InternshipsPage({ searchParams }: PageProps<"/internships">) {
  const { supabase, user } = await requireSession();
  const filters = listingFiltersSchema.parse(await searchParams);
  const { rows, total } = await listListings(supabase, user.id, filters);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const hasFilters = Boolean(
    filters.q ||
    filters.category ||
    filters.tier ||
    filters.arrangement ||
    filters.skill ||
    filters.show !== "active",
  );
  const skillName = filters.skill
    ? SKILL_TAXONOMY.find((skill) => skill.slug === filters.skill)?.name
    : undefined;

  return (
    <>
      <PageHeader
        title="Find Internships"
        description="Every listing collected by the research agent, with its verification status and how well it matches your primary resume."
      />

      <form
        action="/internships"
        method="get"
        className="border-border bg-surface mb-4 grid gap-3 rounded-lg border p-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr_1fr_auto] lg:items-end"
      >
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="q">Search</Label>
          <Input
            id="q"
            name="q"
            type="search"
            defaultValue={filters.q ?? ""}
            placeholder="Title, company or keyword"
            maxLength={120}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="category">Category</Label>
          <Select id="category" name="category" defaultValue={filters.category ?? ""}>
            <option value="">All categories</option>
            {INTERNSHIP_CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {CATEGORY_LABELS[category]}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="tier">Verification</Label>
          <Select id="tier" name="tier" defaultValue={filters.tier ?? ""}>
            <option value="">Any status</option>
            {VERIFICATION_TIERS.map((tier) => (
              <option key={tier} value={tier}>
                {TIER_META[tier].label}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="arrangement">Work arrangement</Label>
          <Select id="arrangement" name="arrangement" defaultValue={filters.arrangement ?? ""}>
            <option value="">Any</option>
            {WORK_ARRANGEMENTS.map((arrangement) => (
              <option key={arrangement} value={arrangement}>
                {ARRANGEMENT_LABELS[arrangement]}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="sort">Sort by</Label>
          <Select id="sort" name="sort" defaultValue={filters.sort}>
            {Object.entries(SORT_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex items-center gap-2">
          <Button type="submit" variant="primary">
            Apply
          </Button>
          {hasFilters ? (
            <Button asChild variant="ghost">
              <Link href="/internships">Reset</Link>
            </Button>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px] sm:col-span-2 lg:col-span-6">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              name="show"
              value="all"
              defaultChecked={filters.show === "all"}
              className="size-4 accent-[var(--primary)]"
            />
            Include closed and expired listings
          </label>
          {filters.skill ? (
            <>
              <input type="hidden" name="skill" value={filters.skill} />
              <Badge tone="info">Requires skill: {skillName ?? filters.skill}</Badge>
            </>
          ) : null}
        </div>
      </form>

      <Card>
        {rows.length === 0 ? (
          <EmptyState
            icon={Search}
            title={hasFilters ? "No internships match these filters" : "No internships collected yet"}
            description={
              filters.sort === "match" && !hasFilters
                ? "Match sorting only shows listings that were compared with a resume. Upload a resume, or switch to another sort order."
                : hasFilters
                  ? "Try removing a filter or searching for something broader."
                  : "Start a research run and listings will appear here as they are found and verified."
            }
            action={
              <Button asChild>
                <Link href={hasFilters ? "/internships" : "/research"}>
                  {hasFilters ? "Clear filters" : "Open Research Agent"}
                </Link>
              </Button>
            }
          />
        ) : (
          <>
            {/* Phones and narrow windows: one card per listing instead of a wide table. */}
            <ul className="divide-border flex flex-col divide-y md:hidden">
              {rows.map((listing) => (
                <li key={listing.id} className="flex flex-col gap-2 p-3">
                  <div>
                    <Link href={`/internships/${listing.id}`} className="font-medium hover:underline">
                      {listing.title}
                    </Link>
                    <p className="text-muted-foreground mt-0.5 text-xs">
                      {listing.company_name} · {CATEGORY_LABELS[listing.category]}
                    </p>
                    <p className="text-muted-foreground mt-0.5 text-xs">{placeOf(listing)}</p>
                  </div>
                  <ListingBadges listing={listing} />
                  <VerificationBadge tier={listing.verification_tier} className="self-start" />
                  <dl className="text-muted-foreground flex flex-wrap items-center gap-x-5 gap-y-1 text-xs">
                    <div className="flex items-center gap-2">
                      <dt>Verification</dt>
                      <dd>
                        <ScoreMeter
                          score={listing.last_verified_at ? listing.verification_score : null}
                          label="Verification score"
                        />
                      </dd>
                    </div>
                    <div className="flex items-center gap-2">
                      <dt>Match</dt>
                      <dd>
                        <ScoreMeter score={listing.matchScore} label="Match score" />
                      </dd>
                    </div>
                  </dl>
                  <p className="text-muted-foreground text-xs">
                    {listing.posted_at
                      ? `Posted ${formatDate(listing.posted_at)}`
                      : "Posting date not stated"}{" "}
                    ·{" "}
                    {listing.last_verified_at
                      ? `checked ${relativeDays(listing.last_verified_at)}`
                      : "not checked yet"}
                  </p>
                </li>
              ))}
            </ul>
            <div className="hidden md:block">
              <Table>
                <thead>
                  <tr>
                    <Th>Internship</Th>
                    <Th>Posted</Th>
                    <Th>Verification</Th>
                    <Th>Score</Th>
                    <Th>Match</Th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((listing) => (
                    <tr key={listing.id} className="hover:bg-muted/50">
                      <Td>
                        <Link href={`/internships/${listing.id}`} className="font-medium hover:underline">
                          {listing.title}
                        </Link>
                        <p className="text-muted-foreground mt-0.5 text-xs">
                          {listing.company_name} · {CATEGORY_LABELS[listing.category]}
                        </p>
                        <p className="text-muted-foreground mt-0.5 text-xs">{placeOf(listing)}</p>
                        <ListingBadges listing={listing} className="mt-1" />
                      </Td>
                      <Td className="text-muted-foreground whitespace-nowrap">
                        {listing.posted_at ? (
                          formatDate(listing.posted_at)
                        ) : (
                          <span title="The source does not state a posting date.">Date not stated</span>
                        )}
                        <span className="block text-xs">
                          First seen {relativeDays(listing.first_seen_at)}
                        </span>
                      </Td>
                      <Td>
                        <VerificationBadge tier={listing.verification_tier} />
                        <span className="text-muted-foreground mt-1 block text-xs">
                          {listing.last_verified_at
                            ? `Checked ${relativeDays(listing.last_verified_at)}`
                            : "Not checked yet"}
                        </span>
                      </Td>
                      <Td>
                        <ScoreMeter
                          score={listing.last_verified_at ? listing.verification_score : null}
                          label="Verification score"
                        />
                      </Td>
                      <Td>
                        <ScoreMeter score={listing.matchScore} label="Match score" />
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </div>
          </>
        )}
      </Card>

      {total > 0 ? (
        <nav
          aria-label="Pagination"
          className="text-muted-foreground mt-3 flex items-center justify-between text-[13px]"
        >
          <span className="tabular">
            {(filters.page - 1) * PAGE_SIZE + 1}–{Math.min(filters.page * PAGE_SIZE, total)} of {total}
          </span>
          <div className="flex gap-2">
            {filters.page > 1 ? (
              <Button asChild size="sm">
                <Link href={pageHref(filters, filters.page - 1)}>Previous</Link>
              </Button>
            ) : null}
            {filters.page < pages ? (
              <Button asChild size="sm">
                <Link href={pageHref(filters, filters.page + 1)}>Next</Link>
              </Button>
            ) : null}
          </div>
        </nav>
      ) : null}
      <p className="text-muted-foreground mt-4 max-w-3xl text-xs">
        Verification and match scores describe the evidence we found and how your resume compares with the
        stated requirements. Neither is a prediction or a guarantee that a company will hire.
      </p>
    </>
  );
}

import { Check, CircleHelp, Minus, TriangleAlert, X } from "lucide-react";
import type { ReactNode } from "react";
import { ExternalLink, hostOf } from "@/components/shared/external-link";
import { VerificationBadge } from "@/components/shared/verification-badge";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Meter, Table, Td, Th } from "@/components/ui/misc";
import { formatDate, formatDateTime, relativeDays } from "@/lib/dates";
import {
  CONFIDENCE_META,
  EVIDENCE_TYPE_LABELS,
  LINK_STATUS_LABELS,
  OPEN_STATUS_LABELS,
  TIER_META,
  type Tone,
} from "@/lib/domain/enums";
import type { ListingDetail } from "@/server/listings/queries";

const POSTED_SOURCE: Record<string, string> = {
  ats_api: "reported by the company's careers system",
  page: "read from the posting page",
  search: "reported by the search result, not confirmed",
  archive: "earliest archived copy of the page",
  unknown: "source unknown",
};

function Tri({
  value,
  yes,
  no,
  unknown,
}: {
  value: boolean | null;
  yes: string;
  no: string;
  unknown: string;
}) {
  const [Icon, tone, text]: [typeof Check, Tone, string] =
    value === true
      ? [Check, "good", yes]
      : value === false
        ? [X, "critical", no]
        : [CircleHelp, "neutral", unknown];
  return (
    <Badge tone={tone}>
      <Icon aria-hidden /> {text}
    </Badge>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="border-border grid grid-cols-[10rem_1fr] gap-3 border-b py-2.5 text-[13px] last:border-b-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}

/** The verification profile: every fact shown here comes from a stored check, with its source. */
export function VerificationProfile({ detail }: { detail: ListingDetail }) {
  const { listing, company, latestCheck } = detail;
  const flags = latestCheck?.flags ?? [];
  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Verification profile</CardTitle>
          <CardDescription>{TIER_META[listing.verification_tier].description}</CardDescription>
        </div>
        <VerificationBadge tier={listing.verification_tier} />
      </CardHeader>
      <CardContent>
        <dl>
          <Fact label="Company">{listing.company_name}</Fact>
          <Fact label="Company website">
            {company?.website_url ? (
              <ExternalLink href={company.website_url}>{hostOf(company.website_url)}</ExternalLink>
            ) : (
              "Not available"
            )}
          </Fact>
          <Fact label="Original listing">
            <ExternalLink href={listing.source_url}>
              {hostOf(listing.source_url) || listing.source_url}
            </ExternalLink>
            <span className="text-muted-foreground ml-2 text-xs">via {listing.source_name}</span>
          </Fact>
          <Fact label="Date posted">
            {listing.posted_at ? (
              <>
                {formatDate(listing.posted_at)}{" "}
                <span className="text-muted-foreground text-xs">
                  ({POSTED_SOURCE[listing.posted_at_source] ?? "source unknown"})
                </span>
              </>
            ) : (
              "Not available: the source does not state when this was posted."
            )}
          </Fact>
          <Fact label="Last verified">
            {latestCheck
              ? `${formatDateTime(latestCheck.checked_at)} (${relativeDays(latestCheck.checked_at)})`
              : "Not verified yet. It will be checked in the next research run."}
          </Fact>
          <Fact label="Application status">
            {latestCheck ? (
              <Badge
                tone={
                  latestCheck.application_status === "open"
                    ? "good"
                    : latestCheck.application_status === "closed"
                      ? "critical"
                      : "neutral"
                }
              >
                {OPEN_STATUS_LABELS[latestCheck.application_status]}
              </Badge>
            ) : (
              "Unknown"
            )}
          </Fact>
          <Fact label="Application link">
            {latestCheck ? (
              <>
                <Badge
                  tone={
                    latestCheck.link_status === "working"
                      ? "good"
                      : latestCheck.link_status === "broken" ||
                          latestCheck.link_status === "redirected_generic"
                        ? "critical"
                        : "neutral"
                  }
                >
                  {LINK_STATUS_LABELS[latestCheck.link_status]}
                </Badge>
                {latestCheck.http_status ? (
                  <span className="tabular text-muted-foreground ml-2 text-xs">
                    HTTP {latestCheck.http_status}
                  </span>
                ) : null}
                {latestCheck.breakdown?.linkReason ? (
                  <p className="text-muted-foreground mt-1 text-xs">{latestCheck.breakdown.linkReason}</p>
                ) : null}
              </>
            ) : (
              "Not checked yet"
            )}
          </Fact>
          <Fact label="On official site">
            <Tri
              value={latestCheck?.on_official_site ?? null}
              yes="Yes, on the company's own careers system"
              no="No, only seen on third-party sites"
              unknown="Could not be determined"
            />
          </Fact>
          <Fact label="In live careers feed">
            <Tri
              value={latestCheck?.in_live_feed ?? null}
              yes="Yes, currently listed"
              no="No longer listed"
              unknown="No official feed available to check"
            />
          </Fact>
          <Fact label="Reposted">
            {listing.repost_count > 0 ? (
              <Badge tone="warning">
                <TriangleAlert aria-hidden /> Seen {listing.repost_count} earlier time
                {listing.repost_count === 1 ? "" : "s"} under the same title
              </Badge>
            ) : (
              "No earlier copies of this posting were found"
            )}
          </Fact>
          <Fact label="Warning signs">
            {flags.length === 0 ? (
              latestCheck ? (
                "None detected"
              ) : (
                "Not checked yet"
              )
            ) : (
              <ul className="flex flex-col gap-1.5">
                {flags.map((flag) => (
                  <li key={flag.code} className="flex items-start gap-2">
                    <Badge
                      tone={
                        flag.severity === "high"
                          ? "critical"
                          : flag.severity === "medium"
                            ? "warning"
                            : "neutral"
                      }
                    >
                      <TriangleAlert aria-hidden /> {flag.severity}
                    </Badge>
                    <span>{flag.detail}</span>
                  </li>
                ))}
              </ul>
            )}
          </Fact>
        </dl>
      </CardContent>
    </Card>
  );
}

/** The 0–100 score, with every component and penalty that produced it. */
export function ScoreBreakdown({ detail }: { detail: ListingDetail }) {
  const breakdown = detail.latestCheck?.breakdown;
  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>How the verification score was calculated</CardTitle>
          <CardDescription>
            The score adds up fixed points for each check below. It measures how well the posting could be
            verified, not your chances of being hired.
          </CardDescription>
        </div>
        {detail.latestCheck ? (
          <span className="tabular text-2xl font-semibold">
            {detail.latestCheck.score}
            <span className="text-muted-foreground text-sm font-normal">/100</span>
          </span>
        ) : null}
      </CardHeader>
      {breakdown ? (
        <>
          <Table>
            <thead>
              <tr>
                <Th>Check</Th>
                <Th className="w-40">Points</Th>
                <Th>Why</Th>
              </tr>
            </thead>
            <tbody>
              {breakdown.components.map((component) => (
                <tr key={component.key}>
                  <Td className="font-medium whitespace-nowrap">{component.label}</Td>
                  <Td>
                    <div className="flex items-center gap-2">
                      <span className="tabular w-12 text-xs">
                        {component.points} / {component.max}
                      </span>
                      <Meter
                        value={component.points}
                        max={component.max}
                        label={`${component.label}: ${component.points} of ${component.max} points`}
                        className="w-16"
                      />
                    </div>
                  </Td>
                  <Td className="text-muted-foreground">{component.explanation}</Td>
                </tr>
              ))}
              {breakdown.penalties.map((penalty) => (
                <tr key={penalty.code}>
                  <Td className="font-medium whitespace-nowrap">
                    <span className="inline-flex items-center gap-1.5">
                      <Minus className="text-critical size-3.5" aria-hidden /> Penalty
                    </span>
                  </Td>
                  <Td className="tabular text-xs">−{penalty.points}</Td>
                  <Td className="text-muted-foreground">{penalty.explanation}</Td>
                </tr>
              ))}
              <tr>
                <Td className="border-b-0 font-semibold">Total</Td>
                <Td className="tabular border-b-0 font-semibold">{breakdown.total} / 100</Td>
                <Td className="text-muted-foreground border-b-0">{breakdown.tierReason}</Td>
              </tr>
            </tbody>
          </Table>
        </>
      ) : (
        <CardContent>
          <p className="text-muted-foreground text-[13px]">
            This listing has not been verified yet, so there is no score. It will be checked in the next
            research run.
          </p>
        </CardContent>
      )}
    </Card>
  );
}

export function EvidenceList({ detail }: { detail: ListingDetail }) {
  const usable = detail.evidence.filter((item) => item.link_ok !== false);
  const dead = detail.evidence.length - usable.length;
  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Hiring evidence for {detail.listing.company_name}</CardTitle>
          <CardDescription>
            Public sources collected by the research agent. Evidence is about the company&apos;s recent hiring
            in general; it does not show that someone was hired through this particular posting.
          </CardDescription>
        </div>
      </CardHeader>
      <CardContent>
        {usable.length === 0 ? (
          <p className="text-muted-foreground text-[13px]">
            No public hiring evidence is available for this company. That is not a sign the company is not
            hiring; it means no proof could be found, so none is claimed.
          </p>
        ) : (
          <ul className="divide-border flex flex-col divide-y">
            {usable.map((item) => (
              <li key={item.id} className="py-3 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[13px] font-medium">{EVIDENCE_TYPE_LABELS[item.evidence_type]}</span>
                  <Badge tone={CONFIDENCE_META[item.confidence].tone}>
                    {CONFIDENCE_META[item.confidence].label}
                  </Badge>
                  {item.is_official_source ? <Badge tone="info">Official company source</Badge> : null}
                </div>
                <p className="mt-1 text-[13px]">{item.demonstrates}</p>
                {item.snippet ? (
                  <p className="border-border text-muted-foreground mt-1 border-l-2 pl-2 text-xs">
                    “{item.snippet}”
                  </p>
                ) : null}
                <dl className="text-muted-foreground mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs">
                  <div className="flex gap-1">
                    <dt>Source:</dt>
                    <dd>
                      <ExternalLink href={item.source_url}>
                        {item.title ? `${item.source_name}: ${item.title.slice(0, 80)}` : item.source_name}
                      </ExternalLink>
                    </dd>
                  </div>
                  <div className="flex gap-1">
                    <dt>Published:</dt>
                    <dd>{item.published_at ? formatDate(item.published_at) : "not stated by the source"}</dd>
                  </div>
                  <div className="flex gap-1">
                    <dt>Collected:</dt>
                    <dd>{formatDate(item.collected_at)}</dd>
                  </div>
                  <div className="flex gap-1">
                    <dt>Link:</dt>
                    <dd>
                      {item.link_ok === true
                        ? `worked when checked ${formatDate(item.link_checked_at)}`
                        : "not checked yet"}
                    </dd>
                  </div>
                  <div className="flex gap-1">
                    <dt>Classified by:</dt>
                    <dd>
                      {item.classification_method === "llm"
                        ? "AI model, confidence set by fixed rules"
                        : item.classification_method === "system"
                          ? "direct check of the official feed"
                          : "keyword rules"}
                    </dd>
                  </div>
                </dl>
              </li>
            ))}
          </ul>
        )}
        {dead > 0 ? (
          <p className="text-muted-foreground mt-3 text-xs">
            {dead} earlier source{dead === 1 ? "" : "s"} no longer load{dead === 1 ? "s" : ""} and{" "}
            {dead === 1 ? "is" : "are"} not shown or counted.
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}

export function VerificationHistory({ detail }: { detail: ListingDetail }) {
  if (detail.history.length === 0) return null;
  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Verification history</CardTitle>
          <CardDescription>
            Each check is kept, so you can see how this posting&apos;s status changed over time.
          </CardDescription>
        </div>
      </CardHeader>
      <Table>
        <thead>
          <tr>
            <Th>Checked</Th>
            <Th>Result</Th>
            <Th>Score</Th>
            <Th>Link</Th>
            <Th>Applications</Th>
          </tr>
        </thead>
        <tbody>
          {detail.history.map((check) => (
            <tr key={check.id}>
              <Td className="whitespace-nowrap">{formatDateTime(check.checked_at)}</Td>
              <Td>
                <VerificationBadge tier={check.tier} />
              </Td>
              <Td className="tabular">{check.score}</Td>
              <Td className="text-muted-foreground">
                {LINK_STATUS_LABELS[check.link_status].split(" (")[0]}
              </Td>
              <Td className="text-muted-foreground">{OPEN_STATUS_LABELS[check.application_status]}</Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </Card>
  );
}

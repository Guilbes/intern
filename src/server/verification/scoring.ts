import type { LinkStatus, OpenStatus, SourceType, VerificationTier } from "@/lib/domain/enums";
import type { ScoreComponent, SuspiciousFlag, VerificationBreakdown } from "@/lib/domain/schemas";
import { daysBetween } from "@/lib/dates";
import { clamp } from "@/lib/utils";
import type { EvidenceSummary } from "./evidence-rules";

export type VerificationSignals = {
  sourceType: SourceType;
  /** Listing confirmed present on the company's own site / careers system. Null = could not be determined. */
  onOfficialSite: boolean | null;
  /** Listing present in the company's official job feed right now. Null = no feed available. */
  inLiveFeed: boolean | null;
  linkStatus: LinkStatus;
  applicationStatus: OpenStatus;
  postedAt: Date | null;
  repostCount: number;
  /** Number of distinct places the listing was seen. */
  sourceCount: number;
  /** Do the job-board copies agree with the official posting? Null = nothing to compare. */
  crossSourceConsistent: boolean | null;
  evidence: EvidenceSummary;
  flags: readonly SuspiciousFlag[];
  now: Date;
};

export type VerificationOutcome = {
  score: number;
  tier: VerificationTier;
  breakdown: VerificationBreakdown;
  postingAgeDays: number | null;
};

export const VERIFICATION_WEIGHTS = {
  official: 25,
  openStatus: 20,
  link: 15,
  recency: 15,
  evidence: 15,
  repost: 5,
  consistency: 5,
} as const;

const PENALTY_BY_SEVERITY = { high: 15, medium: 7, low: 3 } as const;
export const MAX_TOTAL_PENALTY = 40;

function officialComponent(s: VerificationSignals): ScoreComponent {
  const max = VERIFICATION_WEIGHTS.official;
  const base = { key: "official", label: "Official company posting", max };
  if (s.inLiveFeed === true && (s.sourceType === "company_ats" || s.sourceType === "government_board")) {
    return { ...base, points: max, explanation: "Read directly from the employer's own job feed." };
  }
  if (s.onOfficialSite === true) {
    return {
      ...base,
      points: 20,
      explanation: "Found elsewhere and then confirmed on the company's own careers site.",
    };
  }
  if (s.onOfficialSite === false) {
    return {
      ...base,
      points: 0,
      explanation: "The posting could not be found on the company's own careers site.",
    };
  }
  if (
    s.sourceType === "company_ats" ||
    s.sourceType === "company_site" ||
    s.sourceType === "government_board"
  ) {
    return {
      ...base,
      points: 12,
      explanation:
        "Originally from an official source, but it could not be re-confirmed there in this check.",
    };
  }
  if (s.sourceType === "university_board") {
    return {
      ...base,
      points: 10,
      explanation: "Listed on a university board; not yet confirmed on the company's site.",
    };
  }
  return {
    ...base,
    points: 4,
    explanation: "Seen only on a job board or in search results; not confirmed on the company's site.",
  };
}

function openStatusComponent(s: VerificationSignals): ScoreComponent {
  const max = VERIFICATION_WEIGHTS.openStatus;
  const base = { key: "open_status", label: "Confirmed open for applications", max };
  if (s.applicationStatus === "closed" || s.inLiveFeed === false) {
    return {
      ...base,
      points: 0,
      explanation: "The posting is closed or has been removed from the official feed.",
    };
  }
  if (s.inLiveFeed === true) {
    return { ...base, points: max, explanation: "Currently present in the employer's live job feed." };
  }
  if (s.applicationStatus === "open") {
    return { ...base, points: 12, explanation: "The posting page shows an active application option." };
  }
  return { ...base, points: 5, explanation: "Open status could not be confirmed either way." };
}

function linkComponent(s: VerificationSignals): ScoreComponent {
  const max = VERIFICATION_WEIGHTS.link;
  const base = { key: "link", label: "Working application link", max };
  switch (s.linkStatus) {
    case "working":
      return {
        ...base,
        points: max,
        explanation: "The application link loads. This alone does not prove active hiring.",
      };
    case "blocked":
      return {
        ...base,
        points: 6,
        explanation: "The site blocked the automated check, so the link is untested.",
      };
    case "redirected_generic":
      return {
        ...base,
        points: 3,
        explanation: "The link redirects to a general page rather than this posting.",
      };
    case "unchecked":
      return { ...base, points: 0, explanation: "The link has not been checked yet." };
    case "broken":
      return { ...base, points: 0, explanation: "The application link is broken." };
  }
}

function recencyComponent(s: VerificationSignals, ageDays: number | null): ScoreComponent {
  const max = VERIFICATION_WEIGHTS.recency;
  const base = { key: "recency", label: "Recent posting date", max };
  if (ageDays === null) {
    return { ...base, points: 4, explanation: "The original posting date is not available." };
  }
  const points = ageDays <= 14 ? 15 : ageDays <= 30 ? 12 : ageDays <= 60 ? 7 : ageDays <= 90 ? 3 : 0;
  return { ...base, points, explanation: `Posted ${ageDays} day${ageDays === 1 ? "" : "s"} ago.` };
}

function evidenceComponent(s: VerificationSignals): ScoreComponent {
  const max = VERIFICATION_WEIGHTS.evidence;
  const base = { key: "evidence", label: "Supporting hiring evidence", max };
  const { verifiedHire, recruiting, unconfirmed } = s.evidence;
  if (verifiedHire > 0) {
    return {
      ...base,
      points: max,
      explanation: `${verifiedHire} verified public source${verifiedHire === 1 ? "" : "s"} showing the company recently brought on interns or entry-level staff.`,
    };
  }
  if (recruiting > 0) {
    return {
      ...base,
      points: recruiting >= 2 ? 10 : 7,
      explanation: `${recruiting} source${recruiting === 1 ? "" : "s"} showing recruiting activity. No verified evidence of a recent hire.`,
    };
  }
  return {
    ...base,
    points: 0,
    explanation:
      unconfirmed > 0
        ? "Only low-confidence material was found; it is listed but not counted."
        : "No public hiring evidence was found. That is common and is not a negative finding by itself.",
  };
}

function repostComponent(s: VerificationSignals): ScoreComponent {
  const max = VERIFICATION_WEIGHTS.repost;
  const base = { key: "repost", label: "Reposting history", max };
  if (s.repostCount === 0)
    return { ...base, points: max, explanation: "No reposts of this role have been observed." };
  if (s.repostCount === 1) return { ...base, points: 2, explanation: "This role has been reposted once." };
  return { ...base, points: 0, explanation: `This role has been reposted ${s.repostCount} times.` };
}

function consistencyComponent(s: VerificationSignals): ScoreComponent {
  const max = VERIFICATION_WEIGHTS.consistency;
  const base = { key: "consistency", label: "Consistency across sources", max };
  if (s.crossSourceConsistent === true) {
    return {
      ...base,
      points: max,
      explanation: `Seen on ${s.sourceCount} sources that agree with the official posting.`,
    };
  }
  if (s.crossSourceConsistent === false) {
    return { ...base, points: 0, explanation: "Job-board copies do not match the company's own site." };
  }
  if (s.inLiveFeed === true) {
    return {
      ...base,
      points: max,
      explanation: "The official feed is the reference; there are no conflicting copies.",
    };
  }
  return {
    ...base,
    points: 2,
    explanation: "Only one source is known, so there is nothing to compare against.",
  };
}

function decideTier(
  s: VerificationSignals,
  ageDays: number | null,
): { tier: VerificationTier; reason: string } {
  const highFlag = s.flags.find((flag) => flag.severity === "high");
  if (s.applicationStatus === "closed" || s.inLiveFeed === false) {
    return {
      tier: "stale_or_suspicious",
      reason: "The posting is closed or was removed from the official feed.",
    };
  }
  if (s.linkStatus === "broken") {
    return { tier: "stale_or_suspicious", reason: "The application link is broken." };
  }
  if (highFlag) {
    return { tier: "stale_or_suspicious", reason: `Warning sign: ${highFlag.detail}` };
  }
  if (ageDays !== null && ageDays > 150 && s.inLiveFeed !== true) {
    return {
      tier: "stale_or_suspicious",
      reason: `The posting is ${ageDays} days old and could not be confirmed as still open.`,
    };
  }

  const confirmedOfficial =
    s.inLiveFeed === true ||
    (s.onOfficialSite === true && s.linkStatus === "working" && s.applicationStatus === "open");

  if (confirmedOfficial && s.evidence.verifiedHire > 0) {
    return {
      tier: "verified_recent_hire",
      reason:
        "The posting is live on the company's own system and there is verified evidence the company recently brought on interns or entry-level staff.",
    };
  }
  if (confirmedOfficial) {
    return {
      tier: "verified_active_posting",
      reason: "The posting is confirmed live on the company's own careers system.",
    };
  }
  if (s.evidence.verifiedHire + s.evidence.recruiting > 0) {
    return {
      tier: "recruiting_activity",
      reason: "The company shows recruiting activity, but this posting was not confirmed on its own site.",
    };
  }
  return { tier: "unconfirmed", reason: "Neither the posting nor any hiring activity could be confirmed." };
}

/**
 * Transparent 0–100 verification score. It summarises what could be verified about a
 * posting; it is never a prediction that the company will hire anyone.
 */
export function computeVerification(signals: VerificationSignals): VerificationOutcome {
  const ageDays = signals.postedAt ? Math.max(0, daysBetween(signals.postedAt, signals.now)) : null;

  const components: ScoreComponent[] = [
    officialComponent(signals),
    openStatusComponent(signals),
    linkComponent(signals),
    recencyComponent(signals, ageDays),
    evidenceComponent(signals),
    repostComponent(signals),
    consistencyComponent(signals),
  ];

  let remainingPenalty = MAX_TOTAL_PENALTY;
  const penalties = signals.flags.map((flag) => {
    const points = Math.min(PENALTY_BY_SEVERITY[flag.severity], remainingPenalty);
    remainingPenalty -= points;
    return { code: flag.code, points, explanation: flag.detail };
  });

  const earned = components.reduce((sum, component) => sum + component.points, 0);
  const deducted = penalties.reduce((sum, penalty) => sum + penalty.points, 0);
  const total = clamp(Math.round(earned - deducted), 0, 100);
  const { tier, reason } = decideTier(signals, ageDays);

  return {
    score: total,
    tier,
    postingAgeDays: ageDays,
    breakdown: { components, penalties, total, tierReason: reason },
  };
}

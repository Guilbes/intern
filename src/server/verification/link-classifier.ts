import type { LinkStatus, OpenStatus } from "@/lib/domain/enums";

export type LinkObservation = {
  requestedUrl: string;
  /** Null when the request failed before any response (DNS failure, refused connection, timeout). */
  status: number | null;
  finalUrl: string | null;
  bodyText: string;
  failure?: "dns" | "timeout" | "network" | "blocked_address" | "too_many_redirects";
};

export type LinkClassification = {
  linkStatus: LinkStatus;
  applicationStatus: OpenStatus;
  reason: string;
};

const CLOSED_MARKERS = [
  /no longer (accepting applications|available|open|active|posted)/i,
  /(position|job|role|posting|requisition|opening|vacancy) (has been|is|was) (filled|closed|removed|expired|taken down)/i,
  /(job|position|posting) (has )?expired/i,
  /this (job|position|posting|opportunity) (is|has been) (closed|filled|removed)/i,
  /applications? (are|is|have|has) (now |been )?closed/i,
  /(job|page|posting) (was )?not found/i,
  /sorry,? (but )?(we (can'?t|couldn'?t) find|this (job|position))/i,
  /the job you are looking for (is no longer|does not exist|has been)/i,
];

const OPEN_MARKERS = [
  /apply (now|for this (job|position|role)|today)/i,
  /submit (your )?application/i,
  /start (your )?application/i,
  /"employmentType"\s*:/i, // schema.org JobPosting markup is only emitted for live postings
];

const GENERIC_PATH = /^\/?(careers?|jobs?|openings?|positions?|search|join-us|work-with-us)?\/?$/i;

function safeUrl(value: string | null): URL | null {
  if (!value) return null;
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

/**
 * Turns one HTTP observation of an application link into a link status and an
 * application status. A working link is deliberately NOT treated as proof that the
 * role is open: that requires an explicit open marker or presence in the official feed.
 */
export function classifyLink(observation: LinkObservation): LinkClassification {
  const { status, failure } = observation;

  if (status === null) {
    if (failure === "dns") {
      return {
        linkStatus: "broken",
        applicationStatus: "unknown",
        reason: "The link's domain does not resolve.",
      };
    }
    if (failure === "blocked_address") {
      return {
        linkStatus: "broken",
        applicationStatus: "unknown",
        reason: "The link points to a non-public address.",
      };
    }
    return {
      linkStatus: "blocked",
      applicationStatus: "unknown",
      reason: "The site did not respond in time, so the link could not be checked.",
    };
  }

  if (status === 404 || status === 410) {
    return {
      linkStatus: "broken",
      applicationStatus: "closed",
      reason: `The page returned HTTP ${status} (removed).`,
    };
  }
  if (status === 401 || status === 403 || status === 429 || status === 999) {
    return {
      linkStatus: "blocked",
      applicationStatus: "unknown",
      reason: `The site refused the automated check (HTTP ${status}). Open the link yourself to confirm.`,
    };
  }
  if (status >= 500) {
    return {
      linkStatus: "blocked",
      applicationStatus: "unknown",
      reason: `The site had a server error (HTTP ${status}) during the check.`,
    };
  }
  if (status >= 400) {
    return {
      linkStatus: "broken",
      applicationStatus: "unknown",
      reason: `The page returned HTTP ${status}.`,
    };
  }

  const requested = safeUrl(observation.requestedUrl);
  const final = safeUrl(observation.finalUrl) ?? requested;
  if (requested && final && requested.href !== final.href) {
    const landedOnError =
      final.searchParams.get("error") === "true" || /not[-_]?found|expired|closed/i.test(final.pathname);
    const landedOnGeneric = GENERIC_PATH.test(final.pathname) && !GENERIC_PATH.test(requested.pathname);
    if (landedOnError || landedOnGeneric) {
      return {
        linkStatus: "redirected_generic",
        applicationStatus: landedOnError ? "closed" : "unknown",
        reason: landedOnError
          ? "The link redirects to an error page, which usually means the posting was taken down."
          : "The link redirects to a general careers page instead of this posting.",
      };
    }
  }

  const body = observation.bodyText.slice(0, 200_000);
  const closedMarker = CLOSED_MARKERS.find((marker) => marker.test(body));
  if (closedMarker) {
    return {
      linkStatus: "working",
      applicationStatus: "closed",
      reason: "The page loads but states that the position is closed or no longer available.",
    };
  }
  if (OPEN_MARKERS.some((marker) => marker.test(body))) {
    return {
      linkStatus: "working",
      applicationStatus: "open",
      reason: "The page loads and shows an active application option.",
    };
  }
  return {
    linkStatus: "working",
    applicationStatus: "unknown",
    reason: "The page loads, but it does not clearly state whether applications are still accepted.",
  };
}

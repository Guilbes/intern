import { describe, expect, it } from "vitest";
import {
  assessEvidenceConfidence,
  summarizeEvidence,
  type EvidenceRecord,
} from "@/server/verification/evidence-rules";
import { detectSuspiciousFlags, type FlagInput } from "@/server/verification/flags";
import { classifyLink } from "@/server/verification/link-classifier";
import {
  computeVerification,
  VERIFICATION_WEIGHTS,
  type VerificationSignals,
} from "@/server/verification/scoring";

const NOW = new Date("2026-12-01T00:00:00Z");
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000);
const NO_EVIDENCE = { verifiedHire: 0, recruiting: 0, unconfirmed: 0, total: 0 };

function signals(overrides: Partial<VerificationSignals> = {}): VerificationSignals {
  return {
    sourceType: "company_ats",
    onOfficialSite: true,
    inLiveFeed: true,
    linkStatus: "working",
    applicationStatus: "open",
    postedAt: daysAgo(5),
    repostCount: 0,
    sourceCount: 1,
    crossSourceConsistent: null,
    evidence: NO_EVIDENCE,
    flags: [],
    now: NOW,
    ...overrides,
  };
}

describe("computeVerification", () => {
  it("weights add up to exactly 100", () => {
    expect(Object.values(VERIFICATION_WEIGHTS).reduce((a, b) => a + b, 0)).toBe(100);
  });

  it("gives a live official posting without hiring evidence a high score but not the top tier", () => {
    const outcome = computeVerification(signals());
    expect(outcome.tier).toBe("verified_active_posting");
    expect(outcome.score).toBe(85); // everything except the 15 evidence points
    expect(outcome.breakdown.components.find((c) => c.key === "evidence")?.points).toBe(0);
  });

  it("reaches the top tier only with verified hire evidence", () => {
    const outcome = computeVerification(
      signals({ evidence: { verifiedHire: 1, recruiting: 0, unconfirmed: 0, total: 1 } }),
    );
    expect(outcome.tier).toBe("verified_recent_hire");
    expect(outcome.score).toBe(100);
  });

  it("does not treat a working link on a job board as proof of an active posting", () => {
    const outcome = computeVerification(
      signals({
        sourceType: "job_board",
        onOfficialSite: null,
        inLiveFeed: null,
        applicationStatus: "unknown",
      }),
    );
    expect(outcome.tier).toBe("unconfirmed");
    expect(outcome.score).toBeLessThan(50);
  });

  it("classifies job-board listings with recruiting evidence as recruiting activity", () => {
    const outcome = computeVerification(
      signals({
        sourceType: "search_result",
        onOfficialSite: null,
        inLiveFeed: null,
        applicationStatus: "unknown",
        evidence: { verifiedHire: 0, recruiting: 2, unconfirmed: 0, total: 2 },
      }),
    );
    expect(outcome.tier).toBe("recruiting_activity");
  });

  it("marks closed, removed and broken postings as stale", () => {
    expect(computeVerification(signals({ applicationStatus: "closed" })).tier).toBe("stale_or_suspicious");
    expect(computeVerification(signals({ inLiveFeed: false })).tier).toBe("stale_or_suspicious");
    expect(computeVerification(signals({ linkStatus: "broken", inLiveFeed: null })).tier).toBe(
      "stale_or_suspicious",
    );
  });

  it("marks very old unconfirmed postings as stale but keeps old ones that are still in the live feed", () => {
    expect(
      computeVerification(signals({ postedAt: daysAgo(200), inLiveFeed: null, sourceType: "job_board" }))
        .tier,
    ).toBe("stale_or_suspicious");
    expect(computeVerification(signals({ postedAt: daysAgo(160) })).tier).toBe("verified_active_posting");
  });

  it("applies penalties for flags, caps them, and a high-severity flag forces the stale tier", () => {
    const flag = (severity: "high" | "medium" | "low", code: string) => ({ code, severity, detail: code });
    const medium = computeVerification(signals({ flags: [flag("medium", "a")] }));
    expect(medium.score).toBe(78);
    expect(medium.tier).toBe("verified_active_posting");

    const many = computeVerification(
      signals({ flags: [flag("high", "a"), flag("high", "b"), flag("high", "c"), flag("high", "d")] }),
    );
    expect(many.breakdown.penalties.reduce((sum, p) => sum + p.points, 0)).toBe(40);
    expect(many.tier).toBe("stale_or_suspicious");
  });

  it("never leaves the 0–100 range and reports the same total it returns", () => {
    const worst = computeVerification(
      signals({
        sourceType: "search_result",
        onOfficialSite: false,
        inLiveFeed: null,
        linkStatus: "broken",
        applicationStatus: "closed",
        postedAt: daysAgo(400),
        repostCount: 5,
        crossSourceConsistent: false,
        flags: [{ code: "x", severity: "high", detail: "x" }],
      }),
    );
    expect(worst.score).toBe(0);
    expect(worst.breakdown.total).toBe(worst.score);
  });

  it("handles a missing posting date without inventing one", () => {
    const outcome = computeVerification(signals({ postedAt: null }));
    expect(outcome.postingAgeDays).toBeNull();
    expect(outcome.breakdown.components.find((c) => c.key === "recency")?.explanation).toMatch(
      /not available/,
    );
  });
});

describe("evidence rules", () => {
  const base = {
    now: NOW,
    method: "llm" as const,
    mentionsInternsOrEntryLevel: true,
    explicitHireStatement: true,
  };

  it("grants high confidence only to recent, explicit, official announcements classified by the model", () => {
    const facts = {
      ...base,
      type: "intern_welcome_announcement" as const,
      isOfficialSource: true,
      publishedAt: daysAgo(60),
    };
    expect(assessEvidenceConfidence(facts)).toBe("high");
    expect(assessEvidenceConfidence({ ...facts, method: "heuristic" })).toBe("medium");
    expect(assessEvidenceConfidence({ ...facts, publishedAt: null })).toBe("medium");
    expect(assessEvidenceConfidence({ ...facts, publishedAt: daysAgo(500) })).toBe("medium");
    expect(
      assessEvidenceConfidence({ ...facts, isOfficialSource: false, explicitHireStatement: false }),
    ).toBe("low");
  });

  it("never rates a personal profile update as high confidence", () => {
    expect(
      assessEvidenceConfidence({
        ...base,
        type: "employee_profile_update",
        isOfficialSource: true,
        publishedAt: daysAgo(10),
      }),
    ).toBe("medium");
    expect(
      assessEvidenceConfidence({
        ...base,
        type: "employee_profile_update",
        isOfficialSource: false,
        publishedAt: null,
      }),
    ).toBe("low");
  });

  it("counts only recent high-confidence hire announcements as verified hires and ignores dead links", () => {
    const record = (overrides: Partial<EvidenceRecord>): EvidenceRecord => ({
      evidence_type: "intern_welcome_announcement",
      confidence: "high",
      published_at: daysAgo(30).toISOString(),
      collected_at: NOW.toISOString(),
      link_ok: true,
      ...overrides,
    });
    const summary = summarizeEvidence(
      [
        record({}),
        record({ link_ok: false }),
        record({ published_at: daysAgo(500).toISOString() }),
        record({ evidence_type: "internship_program_page", confidence: "medium", published_at: null }),
        record({ evidence_type: "employee_profile_update", confidence: "low" }),
      ],
      NOW,
    );
    expect(summary).toEqual({ verifiedHire: 1, recruiting: 2, unconfirmed: 1, total: 4 });
  });
});

describe("detectSuspiciousFlags", () => {
  const input = (overrides: Partial<FlagInput> = {}): FlagInput => ({
    title: "IT Support Intern",
    description: "Support employees with hardware and software issues. ".repeat(10),
    applyUrl: "https://boards.greenhouse.io/acme/jobs/123",
    companyDomain: "acme.com",
    sourceType: "company_ats",
    hasFullDescription: true,
    postedAt: daysAgo(10),
    repostCount: 0,
    now: NOW,
    ...overrides,
  });
  const codes = (flags: ReturnType<typeof detectSuspiciousFlags>) => flags.map((flag) => flag.code);

  it("returns nothing for an ordinary posting", () => {
    expect(detectSuspiciousFlags(input())).toEqual([]);
  });

  it("flags fees, chat-app contact, personal email and sensitive data requests", () => {
    const flags = detectSuspiciousFlags(
      input({
        description:
          "Pay a training fee to start. Contact HR on Telegram or hr.acme@gmail.com. Please send your bank account details. ".repeat(
            4,
          ),
      }),
    );
    expect(codes(flags)).toEqual(
      expect.arrayContaining([
        "payment_requested",
        "chat_app_contact",
        "personal_email_contact",
        "sensitive_information_requested",
      ]),
    );
  });

  it("flags generic forms, age and reposting, and only judges length when the full text is known", () => {
    expect(codes(detectSuspiciousFlags(input({ applyUrl: "https://forms.gle/abc" })))).toContain(
      "generic_form_application",
    );
    expect(codes(detectSuspiciousFlags(input({ postedAt: daysAgo(100) })))).toContain("old_posting");
    expect(codes(detectSuspiciousFlags(input({ postedAt: daysAgo(200) })))).toContain("very_old_posting");
    expect(
      detectSuspiciousFlags(input({ repostCount: 3 })).find((f) => f.code === "reposted_repeatedly")
        ?.severity,
    ).toBe("high");
    expect(codes(detectSuspiciousFlags(input({ description: "Short." })))).toContain("vague_description");
    expect(
      codes(detectSuspiciousFlags(input({ description: "Short.", hasFullDescription: false }))),
    ).not.toContain("vague_description");
  });
});

describe("classifyLink", () => {
  const url = "https://boards.greenhouse.io/acme/jobs/123";
  const observe = (overrides: Partial<Parameters<typeof classifyLink>[0]>) =>
    classifyLink({ requestedUrl: url, status: 200, finalUrl: url, bodyText: "", ...overrides });

  it("treats 404 and 410 as broken and closed", () => {
    expect(observe({ status: 404 })).toMatchObject({ linkStatus: "broken", applicationStatus: "closed" });
    expect(observe({ status: 410 })).toMatchObject({ linkStatus: "broken", applicationStatus: "closed" });
  });

  it("reports bot blocks, server errors and timeouts as unchecked rather than broken", () => {
    for (const status of [401, 403, 429, 503]) {
      expect(observe({ status })).toMatchObject({ linkStatus: "blocked", applicationStatus: "unknown" });
    }
    expect(observe({ status: null, failure: "timeout" }).linkStatus).toBe("blocked");
    expect(observe({ status: null, failure: "dns" }).linkStatus).toBe("broken");
  });

  it("detects closed pages that still return 200", () => {
    expect(observe({ bodyText: "<h1>Sorry, this position has been filled.</h1>" })).toMatchObject({
      linkStatus: "working",
      applicationStatus: "closed",
    });
    expect(
      observe({ bodyText: "We are no longer accepting applications for this role" }).applicationStatus,
    ).toBe("closed");
  });

  it("detects redirects to error and generic pages", () => {
    expect(observe({ finalUrl: "https://boards.greenhouse.io/acme?error=true" })).toMatchObject({
      linkStatus: "redirected_generic",
      applicationStatus: "closed",
    });
    expect(
      observe({
        requestedUrl: "https://acme.com/careers/it-intern-42",
        finalUrl: "https://acme.com/careers",
      }),
    ).toMatchObject({
      linkStatus: "redirected_generic",
      applicationStatus: "unknown",
    });
  });

  it("only reports open when the page shows an application option", () => {
    expect(observe({ bodyText: '<a class="btn">Apply for this job</a>' }).applicationStatus).toBe("open");
    expect(observe({ bodyText: "<p>About our company</p>" }).applicationStatus).toBe("unknown");
  });
});

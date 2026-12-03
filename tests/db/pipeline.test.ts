import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { adminClient, createTestUser, deleteTestUser, type TestUser } from "../support/db";

// Every outbound host "resolves" to a public address, so the SSRF guard is exercised without real DNS.
vi.mock("node:dns/promises", () => ({ lookup: async () => [{ address: "93.184.216.34", family: 4 }] }));

const TOKEN = `acmetest${Date.now()}`;
const COMPANY = `Acme Test ${TOKEN}`;
const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

type Job = {
  id: number;
  title: string;
  content: string;
  first_published: string;
  location: { name: string };
};
const job = (id: number, title: string, content: string, location = "Austin, TX"): Job => ({
  id,
  title,
  content,
  first_published: daysAgo(6),
  location: { name: location },
});

const HELP_DESK = job(
  101,
  "IT Help Desk Intern",
  "<p>Join our IT team for the summer and support 300 employees.</p><h3>Requirements</h3><ul><li>Troubleshooting Windows hardware and software</li><li>Experience with Active Directory</li><li>Currently enrolled in a Bachelor's degree program in Information Technology</li></ul><h3>Preferred qualifications</h3><ul><li>PowerShell scripting</li><li>CompTIA A+</li></ul><p>Pay: $22 per hour.</p>",
);
const SECURITY = job(
  102,
  "Cybersecurity Analyst Intern",
  "<p>Work with our security operations team.</p><h3>Requirements</h3><ul><li>Knowledge of SIEM tools such as Splunk</li><li>Python scripting</li><li>Understanding of the NIST Cybersecurity Framework</li></ul><h3>Nice to have</h3><ul><li>Security+</li></ul>",
  "Remote",
);
const NOT_INTERNSHIPS = [
  job(103, "Senior Software Engineer", "<p>10+ years of experience required.</p>"),
  job(104, "Marketing Intern", "<p>Help with social media campaigns.</p>"),
];

/** What the fake company's job board currently lists. Tests change this between runs. */
let liveJobs: Job[] = [];
const requested: string[] = [];
const realFetch = globalThis.fetch;

function stubbedFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
  if (url.hostname === "127.0.0.1" || url.hostname === "localhost") return realFetch(input, init); // the local Supabase stack
  requested.push(url.href);
  if (url.hostname === "boards-api.greenhouse.io" && url.pathname === `/v1/boards/${TOKEN}/jobs`) {
    return Promise.resolve(
      Response.json({
        jobs: liveJobs.map((item) => ({
          ...item,
          absolute_url: `https://boards.greenhouse.io/${TOKEN}/jobs/${item.id}`,
        })),
      }),
    );
  }
  const posting =
    url.hostname === "boards.greenhouse.io"
      ? url.pathname.match(new RegExp(`^/${TOKEN}/jobs/(\\d+)$`))
      : null;
  if (posting) {
    const found = liveJobs.find((item) => String(item.id) === posting[1]);
    return Promise.resolve(
      found
        ? new Response(
            `<html><body><h1>${found.title}</h1><button>Apply for this job</button></body></html>`,
            { headers: { "content-type": "text/html" } },
          )
        : new Response("<html><body>The job you are looking for is no longer open.</body></html>", {
            status: 404,
          }),
    );
  }
  if (url.hostname === "web.archive.org") return Promise.resolve(Response.json([]));
  return Promise.resolve(new Response("not found", { status: 404 }));
}

const admin = adminClient();
let user: TestUser;
let companyId: string;

async function runResearch(trigger: "manual" | "scheduled") {
  const { createResearchRun } = await import("@/server/research/pipeline");
  const { processJobs } = await import("@/server/queue/worker");
  const runId = await createResearchRun(admin, { userId: trigger === "manual" ? user.id : null, trigger });
  const result = await processJobs({ budgetMs: 60_000 });
  const { data: run } = await admin.from("research_runs").select("*").eq("id", runId).single();
  return { runId, result, run: run! };
}

const listings = async () =>
  (await admin.from("internship_listings").select("*").eq("company_id", companyId).order("title")).data ?? [];

beforeAll(async () => {
  // The queue is global, so start from a clean slate. (Guarded: these tests only run against a local stack.)
  await admin.from("jobs").delete().neq("type", "");
  // Only the fixture company is researched, which keeps the run deterministic.
  await admin.from("companies").update({ is_active: false }).eq("is_active", true);
  vi.stubGlobal("fetch", stubbedFetch);
  for (const key of [
    "OPENAI_API_KEY",
    "TAVILY_API_KEY",
    "BRAVE_SEARCH_API_KEY",
    "USAJOBS_API_KEY",
    "RESEND_API_KEY",
  ])
    delete process.env[key];

  user = await createTestUser("pipeline");
  await admin
    .from("profiles")
    .update({
      degree_level: "bachelor",
      major: "Information Technology",
      graduation_date: "2027-05-15",
      work_authorization: "us_citizen",
      location: "Austin, TX",
    })
    .eq("id", user.id);
  const company = await admin
    .from("companies")
    .insert({
      name: COMPANY,
      normalized_name: COMPANY.toLowerCase(),
      ats_provider: "greenhouse",
      ats_board_token: TOKEN,
      website_url: "https://acme-test.example.com",
      website_domain: "acme-test.example.com",
      careers_url: `https://boards.greenhouse.io/${TOKEN}`,
    })
    .select("id")
    .single();
  if (company.error) throw new Error(company.error.message);
  companyId = company.data.id;

  // A parsed primary resume, stored the same way the upload flow stores it.
  const { extractResumeHeuristically } = await import("@/server/resume/extract-heuristic");
  const rawText =
    "Jordan Rivera\njordan@example.edu\nEDUCATION\nState University\nB.S. in Information Technology, Expected May 2027\nSKILLS\nTechnical: Active Directory, Troubleshooting, TCP/IP\nProgramming Languages: Python, PowerShell\nOperating Systems: Windows 11\nEXPERIENCE\nIT Help Desk Assistant, State University\nAug 2025 - Present\n- Resolved 30+ tickets per week\n";
  const resume = await admin.from("resumes").insert({ user_id: user.id }).select("id").single();
  const profile = extractResumeHeuristically(rawText);
  const version = await admin
    .from("resume_versions")
    .insert({
      resume_id: resume.data!.id,
      user_id: user.id,
      label: "Test",
      storage_path: `${user.id}/test.pdf`,
      original_filename: "test.pdf",
      mime_type: "application/pdf",
      file_size: 100,
      sha256: "b".repeat(64),
      is_primary: true,
      parse_status: "parsed",
      raw_text: rawText,
      profile,
      ai_extraction: profile,
      extraction_method: "heuristic",
    })
    .select("id")
    .single();
  if (version.error) throw new Error(version.error.message);
});

afterAll(async () => {
  vi.unstubAllGlobals();
  await admin.from("jobs").delete().neq("type", "");
  await admin.from("research_runs").delete().or(`user_id.eq.${user?.id},trigger.eq.scheduled`);
  if (companyId) await admin.from("companies").delete().eq("id", companyId);
  await admin.from("companies").update({ is_active: true }).eq("is_active", false);
  await deleteTestUser(user);
});

describe("research pipeline (official feed → verification → matching → reports)", () => {
  it("first run: collects only relevant internships, verifies them and matches the resume", async () => {
    liveJobs = [HELP_DESK, SECURITY, ...NOT_INTERNSHIPS];
    const { run, result } = await runResearch("manual");
    expect(result.remaining).toBe(0);
    expect(result.failed).toBe(0);
    expect(run.status).toBe("succeeded");

    const rows = await listings();
    expect(rows.map((row) => row.title)).toEqual(["Cybersecurity Analyst Intern", "IT Help Desk Intern"]);
    const helpDesk = rows.find((row) => row.title === "IT Help Desk Intern")!;
    expect(helpDesk.category).toBe("help_desk");
    expect(helpDesk.source_type).toBe("company_ats");
    expect(helpDesk.posted_at_source).toBe("ats_api");
    expect(helpDesk.status).toBe("active");
    expect(rows.find((row) => row.title === "Cybersecurity Analyst Intern")!.arrangement).toBe("remote");

    // Verified against the live feed and the posting page; no hiring evidence exists, so it is not "recent hire".
    expect(helpDesk.verification_tier).toBe("verified_active_posting");
    expect(helpDesk.last_verified_at).not.toBeNull();
    const checks = (await admin.from("verification_checks").select("*").eq("listing_id", helpDesk.id)).data!;
    expect(checks).toHaveLength(1);
    expect(checks[0]).toMatchObject({
      link_status: "working",
      application_status: "open",
      in_live_feed: true,
      on_official_site: true,
      http_status: 200,
    });
    expect(checks[0]!.score).toBe(helpDesk.verification_score);
    const breakdown = checks[0]!.score_breakdown as {
      components: Array<{ key: string; points: number }>;
      total: number;
    };
    expect(breakdown.total).toBe(checks[0]!.score);
    // Open roles on the official board count as recruiting activity, which earns partial evidence points only.
    const evidencePoints = breakdown.components.find((component) => component.key === "evidence");
    expect(evidencePoints!.points).toBeGreaterThan(0);
    expect(evidencePoints!.points).toBeLessThan(15);

    // Requirements were split into required and preferred.
    const requirements = helpDesk.requirements as { requiredSkills: string[]; preferredSkills: string[] };
    expect(requirements.requiredSkills).toEqual(
      expect.arrayContaining(["active-directory", "troubleshooting"]),
    );
    expect(requirements.preferredSkills).toContain("powershell");
    expect(requirements.requiredSkills).not.toContain("powershell");
    expect(
      (await admin.from("listing_skills").select("skill_id").eq("listing_id", helpDesk.id)).data!.length,
    ).toBeGreaterThan(1);

    // The user's resume was compared with both listings.
    const matches = (
      await admin.from("resume_matches").select("listing_id, score, result").eq("user_id", user.id)
    ).data!;
    expect(matches).toHaveLength(2);
    const helpDeskMatch = matches.find((match) => match.listing_id === helpDesk.id)!;
    const securityMatch = matches.find((match) => match.listing_id !== helpDesk.id)!;
    expect(helpDeskMatch.score).toBeGreaterThan(securityMatch.score);
    expect(
      (helpDeskMatch.result as { matchedRequiredSkills: string[] }).matchedRequiredSkills.length,
    ).toBeGreaterThan(0);
    expect(
      (securityMatch.result as { missingRequiredSkills: string[] }).missingRequiredSkills.length,
    ).toBeGreaterThan(0);

    const notices = (await admin.from("notifications").select("type").eq("user_id", user.id)).data!.map(
      (row) => row.type,
    );
    expect(notices).toContain("research_finished");
    // Only the feed, the posting pages and the archive were contacted.
    expect(
      requested.every((url) =>
        /^(https:\/\/boards-api\.greenhouse\.io|https:\/\/boards\.greenhouse\.io|https:\/\/web\.archive\.org)\//.test(
          url,
        ),
      ),
    ).toBe(true);
  });

  it("the only evidence stored is the directly observed official feed, never an invented hire", async () => {
    const evidence = (await admin.from("hiring_evidence").select("*").eq("company_id", companyId)).data!;
    for (const item of evidence) {
      expect(item.evidence_type).toBe("active_official_postings");
      expect(item.classification_method).toBe("system");
      expect(item.source_url).toContain(TOKEN);
    }
    expect(
      evidence.some(
        (item) =>
          item.evidence_type === "intern_welcome_announcement" || item.evidence_type === "hiring_update",
      ),
    ).toBe(false);
  });

  it("second run: no duplicates, verification history is appended", async () => {
    await runResearch("manual");
    const rows = await listings();
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      const checks = (await admin.from("verification_checks").select("id").eq("listing_id", row.id)).data!;
      expect(checks).toHaveLength(2);
    }
    expect((await admin.from("resume_matches").select("id").eq("user_id", user.id)).data).toHaveLength(2);
  });

  it("a posting removed from the official feed is closed and its tracker is notified", async () => {
    const before = await listings();
    const security = before.find((row) => row.title === "Cybersecurity Analyst Intern")!;
    await admin
      .from("applications")
      .insert({
        user_id: user.id,
        listing_id: security.id,
        company_name: COMPANY,
        title: security.title,
        status: "planning_to_apply",
      });

    liveJobs = [HELP_DESK];
    const { run } = await runResearch("manual");
    expect(run.status).toBe("succeeded");
    const after = await listings();
    expect(after.find((row) => row.id === security.id)!.status).not.toBe("active");
    expect(after.find((row) => row.title === "IT Help Desk Intern")!.status).toBe("active");
    const notices = (
      await admin
        .from("notifications")
        .select("type, link")
        .eq("user_id", user.id)
        .eq("type", "listing_expired")
    ).data!;
    expect(notices).toHaveLength(1);
    expect(notices[0]!.link).toBe(`/internships/${security.id}`);
  });

  it("weekly run: writes a report with all sections and sends the weekly notifications", async () => {
    const { run } = await runResearch("scheduled");
    expect(run.status).toBe("succeeded");
    const reports = (await admin.from("weekly_reports").select("report, run_id").eq("user_id", user.id))
      .data!;
    expect(reports).toHaveLength(1);
    const { parseWeeklyReport } = await import("@/lib/domain/schemas");
    const report = parseWeeklyReport(reports[0]!.report)!;
    expect(report).not.toBeNull();
    expect(report.totals.activeListings).toBeGreaterThanOrEqual(1);
    expect(report.newInternships.map((item) => item.title)).toContain("IT Help Desk Intern");
    expect(report.bestVerified[0]?.title).toBe("IT Help Desk Intern");
    expect(report.topSkills.length).toBeGreaterThan(0);
    // No recent-hire evidence exists, so the report must not list this company as having it.
    expect(report.companiesWithEvidence.every((item) => !/welcom|hired/i.test(item.strongest))).toBe(true);
    const notices = (await admin.from("notifications").select("type").eq("user_id", user.id)).data!.map(
      (row) => row.type,
    );
    expect(notices).toEqual(expect.arrayContaining(["weekly_report", "new_internships"]));
    const snapshot = (await admin.from("progress_snapshots").select("*").eq("user_id", user.id)).data!;
    expect(snapshot).toHaveLength(1);
  });

  it("an unreachable feed is reported, retried later and never deletes existing listings", async () => {
    vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
      const href = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      return href.includes("boards-api.greenhouse.io")
        ? Promise.resolve(new Response("upstream error", { status: 502 }))
        : stubbedFetch(input, init);
    });
    const { run, runId } = await runResearch("manual");
    vi.stubGlobal("fetch", stubbedFetch);
    expect(["succeeded", "partial"]).toContain(run.status);
    const events = (await admin.from("research_run_events").select("level, message").eq("run_id", runId))
      .data!;
    expect(
      events.some((event) => event.level === "warn" && /official feed could not be read/.test(event.message)),
    ).toBe(true);
    expect((await listings()).find((row) => row.title === "IT Help Desk Intern")!.status).toBe("active");
  });
});

describe("job queue", () => {
  it("hands each job to exactly one worker and respects stage order", async () => {
    await admin.from("jobs").delete().neq("type", "");
    const run = await admin
      .from("research_runs")
      .insert({ user_id: user.id, trigger: "manual" })
      .select("id")
      .single();
    const inserted = await admin.from("jobs").insert([
      { run_id: run.data!.id, type: "finalize", stage: 4, payload: {} },
      { run_id: run.data!.id, type: "discover_ats", stage: 0, payload: { companyIds: [] } },
    ]);
    expect(inserted.error).toBeNull();
    const claims = await Promise.all(
      Array.from({ length: 6 }, () => admin.rpc("claim_next_job", { p_lock_timeout_seconds: 600 })),
    );
    const claimed = claims.flatMap((claim) => claim.data ?? []);
    // Only the stage-0 job is claimable; the finalize job must wait for it.
    expect(claimed).toHaveLength(1);
    expect(claimed[0]!.type).toBe("discover_ats");
    await admin.from("jobs").update({ status: "succeeded" }).eq("id", claimed[0]!.id);
    const next = await admin.rpc("claim_next_job", { p_lock_timeout_seconds: 600 });
    expect(next.data?.[0]?.type).toBe("finalize");
    await admin.from("jobs").delete().eq("run_id", run.data!.id);
  });

  it("recovers a job whose worker died", async () => {
    const run = await admin
      .from("research_runs")
      .insert({ user_id: user.id, trigger: "manual" })
      .select("id")
      .single();
    const stale = await admin
      .from("jobs")
      .insert({
        run_id: run.data!.id,
        type: "finalize",
        stage: 4,
        status: "running",
        attempts: 1,
        locked_at: daysAgo(1),
      })
      .select("id")
      .single();
    const claim = await admin.rpc("claim_next_job", { p_lock_timeout_seconds: 600 });
    expect(claim.data?.[0]?.id).toBe(stale.data!.id);
    expect(claim.data?.[0]?.attempts).toBe(2);
    await admin.from("jobs").delete().eq("run_id", run.data!.id);
  });
});

describe("rate limiter", () => {
  it("allows the configured number of calls per window, then refuses", async () => {
    const key = `test:${Date.now()}`;
    const results: boolean[] = [];
    for (let index = 0; index < 5; index += 1) {
      results.push(
        (await admin.rpc("check_rate_limit", { p_key: key, p_limit: 3, p_window_seconds: 60 }))
          .data as boolean,
      );
    }
    expect(results).toEqual([true, true, true, false, false]);
  });
});

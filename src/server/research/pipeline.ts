import "server-only";
import { z } from "zod";
import { INTERNSHIP_CATEGORIES, TIER_META, type InternshipCategory } from "@/lib/domain/enums";
import { weekStart } from "@/lib/dates";
import { env } from "@/lib/env";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import { errorMessage, mapWithConcurrency } from "@/lib/utils";
import { recomputeMatchesForUser } from "@/server/matching/service";
import { createNotifications, sendEmail, type NewNotification } from "@/server/notifications/service";
import { enqueueJobs, STAGE, type JobRow, type JobType, type NewJob } from "@/server/queue/queue";
import { buildWeeklyReport, saveWeeklyReport } from "@/server/reports/build";
import { upsertProgressSnapshot } from "@/server/roadmap/service";
import { collectCompanyEvidence, recordActivePostingsEvidence } from "@/server/verification/evidence";
import { verifyListings, type VerificationChange } from "@/server/verification/verify";
import { findOrCreateCompany, type CompanyRow } from "./companies";
import { closeListingsMissingFromFeed, ingestPostings } from "./ingest";
import { buildSearchPlan, resultsToLeads } from "./leads";
import { addStats, logRunEvent, type RunStats } from "./runs";
import { fetchAtsFeed, fetchGreenhouseBoardName } from "./sources/ats";
import { isWebSearchConfigured, searchWeb } from "./sources/search";
import type { RawPosting } from "./sources/types";
import { searchUsajobs } from "./sources/usajobs";

const COMPANY_BATCH = 4;
const VERIFY_BATCH = 20;
const EVIDENCE_BATCH = 3;
const USER_BATCH = 10;
const MAX_COMPANIES_MANUAL = 40;
const MAX_EVIDENCE_COMPANIES_PER_RUN = 30;
const MAX_VERIFY_PER_RUN = 600;

export type CreateRunInput = {
  userId: string | null;
  trigger: "manual" | "scheduled";
  categories?: InternshipCategory[];
};

/** Create a research run and its first wave of jobs. Later stages enqueue themselves as they go. */
export async function createResearchRun(admin: AppSupabaseClient, input: CreateRunInput): Promise<string> {
  const categories = input.categories?.length ? input.categories : [...INTERNSHIP_CATEGORIES];
  const { data: run, error } = await admin
    .from("research_runs")
    .insert({ user_id: input.userId, trigger: input.trigger, categories, status: "queued" })
    .select("id")
    .single();
  if (error) throw new Error(`Could not create research run: ${error.message}`);
  const runId = run.id;

  // Official feeds: the user's watchlist first, then the companies researched longest ago.
  let companyIds: string[] = [];
  if (input.userId) {
    const { data: watch } = await admin
      .from("user_company_watchlist")
      .select("company_id")
      .eq("user_id", input.userId);
    companyIds = (watch ?? []).map((row) => row.company_id);
  }
  let companyQuery = admin
    .from("companies")
    .select("id")
    .eq("is_active", true)
    .not("ats_provider", "is", null)
    .neq("source_status", "not_found")
    .order("last_researched_at", { ascending: true, nullsFirst: true });
  if (input.trigger === "manual") companyQuery = companyQuery.limit(MAX_COMPANIES_MANUAL);
  const { data: companies, error: companyError } = await companyQuery;
  if (companyError) throw new Error(`Could not load companies: ${companyError.message}`);
  companyIds = [...new Set([...companyIds, ...(companies ?? []).map((company) => company.id)])];
  if (input.trigger === "manual") companyIds = companyIds.slice(0, MAX_COMPANIES_MANUAL);

  const jobs: NewJob[] = [];
  for (let index = 0; index < companyIds.length; index += COMPANY_BATCH) {
    jobs.push({
      runId,
      userId: input.userId,
      type: "discover_ats",
      stage: STAGE.discover,
      payload: { companyIds: companyIds.slice(index, index + COMPANY_BATCH) },
    });
  }
  if (isWebSearchConfigured()) {
    for (const category of categories) {
      jobs.push({
        runId,
        userId: input.userId,
        type: "discover_search",
        stage: STAGE.discover,
        payload: { category },
      });
    }
  }
  const e = env();
  if (e.USAJOBS_API_KEY && e.USAJOBS_USER_AGENT) {
    jobs.push({
      runId,
      userId: input.userId,
      type: "discover_usajobs",
      stage: STAGE.discover,
      payload: { categories },
    });
  }
  jobs.push({
    runId,
    userId: input.userId,
    type: "collect_evidence",
    stage: STAGE.evidence,
    payload: { processed: 0 },
  });
  jobs.push({
    runId,
    userId: input.userId,
    type: "verify_listings",
    stage: STAGE.verify,
    payload: { processed: 0 },
  });
  jobs.push({
    runId,
    userId: input.userId,
    type: "update_users",
    stage: STAGE.users,
    payload: { cursor: null },
  });
  jobs.push({ runId, userId: input.userId, type: "finalize", stage: STAGE.finalize, maxAttempts: 5 });
  await enqueueJobs(admin, jobs);

  const sources = ["official company career feeds"];
  if (isWebSearchConfigured()) sources.push("web search (job boards, .edu and .gov boards)");
  if (e.USAJOBS_API_KEY && e.USAJOBS_USER_AGENT) sources.push("USAJOBS");
  await logRunEvent(
    admin,
    runId,
    "info",
    `Research queued: ${companyIds.length} company feeds, ${categories.length} categories. Sources: ${sources.join(", ")}.`,
  );
  if (!isWebSearchConfigured()) {
    await logRunEvent(
      admin,
      runId,
      "warn",
      "No web search key is configured, so job boards and public hiring evidence are not searched in this run.",
    );
  }
  return runId;
}

type Handler = (
  admin: AppSupabaseClient,
  job: JobRow,
  run: { id: string; userId: string | null; trigger: "manual" | "scheduled"; startedAt: string },
) => Promise<RunStats>;

// ---------- Stage 0: discovery ----------

async function researchCompanyFeed(
  admin: AppSupabaseClient,
  company: CompanyRow,
  runId: string,
): Promise<RunStats> {
  if (!company.ats_provider || !company.ats_board_token) return {};
  const feed = await fetchAtsFeed(company.ats_provider, company.ats_board_token, company.name);
  const now = new Date().toISOString();
  if (feed.status !== "ok") {
    await admin
      .from("companies")
      .update({
        source_status: feed.status === "not_found" ? "not_found" : "error",
        source_error: feed.error.slice(0, 300),
        last_researched_at: now,
      })
      .eq("id", company.id);
    await logRunEvent(
      admin,
      runId,
      "warn",
      `${company.name}: official feed could not be read (${feed.error}).`,
    );
    return { feedErrors: 1 };
  }
  const { stats, seenDedupeKeys, newListingIds } = await ingestPostings(admin, company, feed.postings);
  const removed = await closeListingsMissingFromFeed(admin, company.id, company.ats_provider, seenDedupeKeys);
  await recordActivePostingsEvidence(admin, company, feed.boardUrl, stats.relevant);
  await admin
    .from("companies")
    .update({ source_status: "ok", source_error: null, last_researched_at: now })
    .eq("id", company.id);
  if (stats.created > 0 || removed.length > 0) {
    await logRunEvent(
      admin,
      runId,
      "info",
      `${company.name}: ${feed.postings.length} open roles on the official board, ${stats.relevant} in-scope internships, ${stats.created} new, ${removed.length} taken down.`,
      { newListingIds },
    );
  }
  if (removed.length > 0)
    await notifyTrackers(
      admin,
      removed.map((listing) => ({
        listingId: listing.id,
        title: listing.title,
        companyName: listing.company_name,
      })),
      "removed",
    );
  return {
    feedsRead: 1,
    postingsRead: feed.postings.length,
    newListings: stats.created,
    updatedListings: stats.updated,
    reposts: stats.reposts + stats.reopened,
    removedListings: removed.length,
  };
}

const discoverAts: Handler = async (admin, job, run) => {
  const { companyIds } = z.object({ companyIds: z.array(z.string().uuid()).max(20) }).parse(job.payload);
  const { data: companies, error } = await admin.from("companies").select("*").in("id", companyIds);
  if (error) throw new Error(`Could not load companies: ${error.message}`);
  const stats: RunStats = {};
  for (const result of await mapWithConcurrency(companies ?? [], 2, (company) =>
    researchCompanyFeed(admin, company, run.id),
  ))
    addStats(stats, result);
  return stats;
};

const discoverSearch: Handler = async (admin, job, run) => {
  const { category } = z.object({ category: z.enum(INTERNSHIP_CATEGORIES) }).parse(job.payload);
  const year = new Date().getUTCFullYear();
  const plans = buildSearchPlan(category, new Date().getUTCMonth() >= 7 ? year + 1 : year);
  const stats: RunStats = { searches: 0, searchResults: 0 };

  const responses = await mapWithConcurrency(plans, 2, (plan) =>
    searchWeb(plan.query, { maxResults: 10, includeDomains: plan.includeDomains, recencyDays: 60 }),
  );
  const results = responses.flatMap((response) => {
    stats.searches = (stats.searches ?? 0) + 1;
    if (!response.ok) {
      stats.searchErrors = (stats.searchErrors ?? 0) + 1;
      return [];
    }
    return response.results;
  });
  stats.searchResults = results.length;
  const leads = resultsToLeads(results);

  // Links to official careers systems: register the company, then read its feed directly.
  const atsLeads = leads.filter((lead) => lead.kind === "ats");
  const newCompanyIds = new Set<string>();
  for (const lead of atsLeads) {
    if (lead.kind !== "ats") continue;
    const { data: known } = await admin
      .from("companies")
      .select("id, last_researched_at")
      .eq("ats_provider", lead.ats.provider)
      .eq("ats_board_token", lead.ats.boardToken)
      .maybeSingle();
    if (known) {
      if (!known.last_researched_at || known.last_researched_at < run.startedAt) newCompanyIds.add(known.id);
      continue;
    }
    const name =
      (lead.ats.provider === "greenhouse" ? await fetchGreenhouseBoardName(lead.ats.boardToken) : null) ??
      lead.ats.boardToken.replace(/[-_]+/g, " ");
    try {
      const company = await findOrCreateCompany(admin, { name, ats: lead.ats });
      newCompanyIds.add(company.id);
      stats.companiesDiscovered = (stats.companiesDiscovered ?? 0) + 1;
    } catch (error) {
      await logRunEvent(
        admin,
        run.id,
        "warn",
        `Could not register company for ${lead.url}: ${errorMessage(error)}`,
      );
    }
  }
  const ids = [...newCompanyIds];
  const followUps: NewJob[] = [];
  for (let index = 0; index < ids.length; index += COMPANY_BATCH) {
    followUps.push({
      runId: run.id,
      userId: run.userId,
      type: "discover_ats",
      stage: STAGE.discover,
      payload: { companyIds: ids.slice(index, index + COMPANY_BATCH) },
    });
  }
  await enqueueJobs(admin, followUps);

  // Job-board and institutional postings: stored as leads that still need official confirmation.
  for (const lead of leads) {
    if (lead.kind !== "posting") continue;
    try {
      const company = await findOrCreateCompany(admin, { name: lead.companyName });
      const posting: RawPosting = {
        sourceName: lead.sourceName,
        sourceType: lead.sourceType,
        externalId: lead.url,
        title: lead.title,
        companyName: company.name,
        location: lead.location,
        descriptionText: lead.snippet,
        hasFullDescription: false,
        url: lead.url,
        applyUrl: lead.url,
        postedAt: lead.publishedAt,
        postedAtSource: "search",
        deadline: null,
        compensation: null,
        internshipHint: true,
        arrangementHint: null,
      };
      const { stats: ingest } = await ingestPostings(admin, company, [posting]);
      addStats(stats, { newListings: ingest.created, updatedListings: ingest.updated });
    } catch (error) {
      await logRunEvent(admin, run.id, "warn", `Could not store lead ${lead.url}: ${errorMessage(error)}`);
    }
  }
  await logRunEvent(
    admin,
    run.id,
    "info",
    `Web search for ${category.replace(/_/g, " ")}: ${results.length} results, ${atsLeads.length} links to official career systems, ${leads.length - atsLeads.length} job-board postings.`,
  );
  return stats;
};

const USAJOBS_KEYWORDS: Partial<Record<InternshipCategory, string>> = {
  help_desk: "IT help desk student trainee",
  it_support: "information technology student trainee",
  cybersecurity: "cybersecurity student trainee",
  information_technology: "IT specialist student trainee",
  computer_science: "computer science student trainee",
  it_risk_management: "IT audit student trainee",
  grc: "compliance student trainee information technology",
  security_analyst: "information security student trainee",
  systems_administration: "systems administration student trainee",
  network_administration: "network student trainee",
};

const discoverUsajobs: Handler = async (admin, job, run) => {
  const { categories } = z.object({ categories: z.array(z.enum(INTERNSHIP_CATEGORIES)) }).parse(job.payload);
  const e = env();
  if (!e.USAJOBS_API_KEY || !e.USAJOBS_USER_AGENT) return {};
  const keywords = [
    ...new Set(
      categories
        .map((category) => USAJOBS_KEYWORDS[category])
        .filter((keyword): keyword is string => Boolean(keyword)),
    ),
  ];
  const stats: RunStats = {};
  for (const keyword of keywords) {
    const response = await searchUsajobs(keyword, {
      apiKey: e.USAJOBS_API_KEY,
      userAgent: e.USAJOBS_USER_AGENT,
    });
    if (!response.ok) {
      await logRunEvent(admin, run.id, "warn", `USAJOBS search "${keyword}" failed: ${response.error}`);
      addStats(stats, { searchErrors: 1 });
      continue;
    }
    const byAgency = new Map<string, RawPosting[]>();
    for (const posting of response.postings)
      byAgency.set(posting.companyName, [...(byAgency.get(posting.companyName) ?? []), posting]);
    for (const [agency, postings] of byAgency) {
      const company = await findOrCreateCompany(admin, {
        name: agency,
        websiteUrl: "https://www.usajobs.gov",
      });
      const { stats: ingest } = await ingestPostings(admin, company, postings);
      addStats(stats, {
        postingsRead: postings.length,
        newListings: ingest.created,
        updatedListings: ingest.updated,
      });
    }
  }
  await logRunEvent(
    admin,
    run.id,
    "info",
    `USAJOBS: ${stats.postingsRead ?? 0} student postings read, ${stats.newListings ?? 0} new.`,
  );
  return stats;
};

// ---------- Stage 1: hiring evidence ----------

const collectEvidence: Handler = async (admin, job, run): Promise<RunStats> => {
  const { processed } = z.object({ processed: z.number().int().min(0) }).parse(job.payload);
  const staleBefore = new Date(Date.now() - 6 * 86_400_000).toISOString();
  const { data: companies, error } = await admin
    .from("companies")
    .select("*, internship_listings!inner(id)")
    .eq("internship_listings.status", "active")
    .or(`last_evidence_check_at.is.null,last_evidence_check_at.lt.${staleBefore}`)
    .order("last_evidence_check_at", { ascending: true, nullsFirst: true })
    .limit(EVIDENCE_BATCH);
  if (error) throw new Error(`Could not load companies for evidence: ${error.message}`);
  if (!companies || companies.length === 0) return {};

  const stats: RunStats = {};
  for (const company of companies) {
    try {
      const result = await collectCompanyEvidence(admin, company);
      addStats(stats, {
        evidenceCompanies: 1,
        evidenceStored: result.stored,
        evidenceDeadLinks: result.rejectedDeadLinks,
      });
      if (result.stored > 0)
        await logRunEvent(
          admin,
          run.id,
          "info",
          `${company.name}: stored ${result.stored} piece(s) of public hiring evidence.`,
        );
    } catch (error) {
      // Stamp the company so one failing source cannot stall the queue.
      await admin
        .from("companies")
        .update({ last_evidence_check_at: new Date().toISOString() })
        .eq("id", company.id);
      await logRunEvent(
        admin,
        run.id,
        "warn",
        `${company.name}: evidence search failed (${errorMessage(error)}).`,
      );
    }
  }
  const total = processed + companies.length;
  if (companies.length === EVIDENCE_BATCH && total < MAX_EVIDENCE_COMPANIES_PER_RUN) {
    await enqueueJobs(admin, [
      {
        runId: run.id,
        userId: run.userId,
        type: "collect_evidence",
        stage: STAGE.evidence,
        payload: { processed: total },
      },
    ]);
  }
  return stats;
};

// ---------- Stage 2: verification ----------

export async function notifyTrackers(
  admin: AppSupabaseClient,
  changes: Array<
    Pick<VerificationChange, "listingId" | "title" | "companyName"> & Partial<VerificationChange>
  >,
  reason: "verification" | "removed",
): Promise<void> {
  if (changes.length === 0) return;
  const { data: applications, error } = await admin
    .from("applications")
    .select("user_id, listing_id")
    .in(
      "listing_id",
      changes.map((change) => change.listingId),
    )
    .not("status", "in", "(rejected,accepted)");
  if (error) throw new Error(`Could not load tracked applications: ${error.message}`);
  const byListing = new Map(changes.map((change) => [change.listingId, change]));
  const today = new Date().toISOString().slice(0, 10);
  const notifications: NewNotification[] = [];
  for (const application of applications ?? []) {
    const change = application.listing_id ? byListing.get(application.listing_id) : undefined;
    if (!change) continue;
    const inactive = reason === "removed" || change.becameInactive;
    notifications.push({
      userId: application.user_id,
      type: inactive ? "listing_expired" : "verification_change",
      title: inactive
        ? `No longer open: ${change.title} at ${change.companyName}`
        : `Verification changed: ${change.title} at ${change.companyName}`,
      body: inactive
        ? "This internship was removed or closed. It has been taken out of your active recommendations."
        : `Now "${TIER_META[change.tier ?? "unconfirmed"].label}" (was "${TIER_META[change.previousTier ?? "unconfirmed"].label}").`,
      link: `/internships/${change.listingId}`,
      dedupeKey: `${inactive ? "expired" : "verification"}:${change.listingId}:${inactive ? "" : `${change.tier}:`}${today}`,
    });
  }
  await createNotifications(admin, notifications);
}

const verifyStage: Handler = async (admin, job, run): Promise<RunStats> => {
  const { processed } = z.object({ processed: z.number().int().min(0) }).parse(job.payload);
  const { data: listings, error } = await admin
    .from("internship_listings")
    .select("*")
    .eq("status", "active")
    .or(`last_verified_at.is.null,last_verified_at.lt.${run.startedAt}`)
    .order("last_verified_at", { ascending: true, nullsFirst: true })
    .limit(VERIFY_BATCH);
  if (error) throw new Error(`Could not load listings to verify: ${error.message}`);
  if (!listings || listings.length === 0) return {};

  const result = await verifyListings(admin, listings, run.id);
  await notifyTrackers(admin, result.changes, "verification");
  const total = processed + listings.length;
  if (listings.length === VERIFY_BATCH && total < MAX_VERIFY_PER_RUN) {
    await enqueueJobs(admin, [
      {
        runId: run.id,
        userId: run.userId,
        type: "verify_listings",
        stage: STAGE.verify,
        payload: { processed: total },
      },
    ]);
  }
  return { verified: result.verified, closedListings: result.closed, tierChanges: result.changes.length };
};

// ---------- Stage 3: per-user results ----------

async function updateUser(
  admin: AppSupabaseClient,
  userId: string,
  run: { id: string; trigger: "manual" | "scheduled" },
): Promise<RunStats> {
  const now = new Date();
  const matches = await recomputeMatchesForUser(admin, userId, now);
  await upsertProgressSnapshot(admin, userId, now);
  const notifications: NewNotification[] = [];
  const week = weekStart(now);

  const newStrong = matches.status === "ok" ? matches.strong.filter((match) => match.isNew) : [];
  if (newStrong.length > 0) {
    const top = newStrong[0];
    notifications.push({
      userId,
      type: "strong_match",
      title:
        newStrong.length === 1 && top
          ? `Strong match: ${top.title} at ${top.companyName}`
          : `${newStrong.length} new strong matches for your resume`,
      body: newStrong
        .slice(0, 3)
        .map((match) => `${match.title} at ${match.companyName} (${match.score}/100)`)
        .join(" · "),
      link: newStrong.length === 1 && top ? `/internships/${top.listingId}` : "/internships?sort=match",
      dedupeKey: `strong:${run.id}`,
    });
  }

  let reportId: string | null = null;
  if (run.trigger === "scheduled") {
    const report = await buildWeeklyReport(admin, userId, week, now);
    reportId = await saveWeeklyReport(admin, userId, report, run.id);
    if (report.totals.newListings > 0) {
      notifications.push({
        userId,
        type: "new_internships",
        title: `${report.totals.newListings} new internship${report.totals.newListings === 1 ? "" : "s"} discovered this week`,
        body: report.newInternships
          .slice(0, 3)
          .map((listing) => `${listing.title} at ${listing.company}`)
          .join(" · "),
        link: "/internships?sort=newest",
        dedupeKey: `new:${week}`,
      });
    }
    notifications.push({
      userId,
      type: "weekly_report",
      title: "Your weekly research report is ready",
      body: `${report.totals.newListings} new, ${report.totals.verifiedListings} verified, ${report.totals.matchingListings} matching your resume.`,
      link: `/reports/${reportId}`,
      dedupeKey: `report:${week}`,
    });
  } else {
    notifications.push({
      userId,
      type: "research_finished",
      title: "Research run finished",
      body:
        matches.status === "ok"
          ? `${matches.computed} listings compared with your resume.`
          : "Upload a resume to get match scores.",
      link: "/research",
      dedupeKey: `run:${run.id}`,
    });
  }
  const created = await createNotifications(admin, notifications);

  if (
    run.trigger === "scheduled" &&
    reportId &&
    created.some((notification) => notification.type === "weekly_report")
  ) {
    const { data: profile } = await admin
      .from("profiles")
      .select("email_notifications")
      .eq("id", userId)
      .maybeSingle();
    if (profile?.email_notifications) {
      const { data: authUser } = await admin.auth.admin.getUserById(userId);
      const email = authUser.user?.email;
      const reportNotice = created.find((notification) => notification.type === "weekly_report");
      if (email && reportNotice) {
        await sendEmail(email, reportNotice.title, [reportNotice.body ?? ""], {
          label: "Open the report",
          path: `/reports/${reportId}`,
        });
      }
    }
  }
  return { usersUpdated: 1, matchesComputed: matches.computed, strongMatches: newStrong.length };
}

const updateUsers: Handler = async (admin, job, run) => {
  const stats: RunStats = {};
  if (run.userId) {
    return updateUser(admin, run.userId, run);
  }
  const { cursor } = z.object({ cursor: z.string().uuid().nullable() }).parse(job.payload);
  let query = admin
    .from("profiles")
    .select("id")
    .eq("weekly_research_enabled", true)
    .order("id")
    .limit(USER_BATCH);
  if (cursor) query = query.gt("id", cursor);
  const { data: profiles, error } = await query;
  if (error) throw new Error(`Could not load users: ${error.message}`);
  for (const profile of profiles ?? []) {
    try {
      addStats(stats, await updateUser(admin, profile.id, run));
    } catch (error) {
      addStats(stats, { userErrors: 1 });
      await logRunEvent(
        admin,
        run.id,
        "error",
        `Could not update results for one user: ${errorMessage(error)}`,
      );
    }
  }
  const last = profiles?.[profiles.length - 1];
  if (profiles && profiles.length === USER_BATCH && last) {
    await enqueueJobs(admin, [
      { runId: run.id, type: "update_users", stage: STAGE.users, payload: { cursor: last.id } },
    ]);
  }
  return stats;
};

// ---------- Stage 4: finalize ----------

const finalize: Handler = async (admin, _job, run) => {
  const { data: jobs, error } = await admin.from("jobs").select("status, result, type").eq("run_id", run.id);
  if (error) throw new Error(`Could not load run jobs: ${error.message}`);
  const stats: RunStats = {};
  let failed = 0;
  for (const job of jobs ?? []) {
    if (job.status === "failed") failed += 1;
    if (job.result && typeof job.result === "object" && !Array.isArray(job.result))
      addStats(stats, job.result as RunStats);
  }
  const { count: activeCount } = await admin
    .from("internship_listings")
    .select("id", { count: "exact", head: true })
    .eq("status", "active");
  stats.activeListings = activeCount ?? 0;
  const { error: updateError } = await admin
    .from("research_runs")
    .update({
      status: failed > 0 ? "partial" : "succeeded",
      stats,
      finished_at: new Date().toISOString(),
      error: failed > 0 ? `${failed} step(s) failed; see the activity log.` : null,
    })
    .eq("id", run.id);
  if (updateError) throw new Error(`Could not finish run: ${updateError.message}`);
  await logRunEvent(
    admin,
    run.id,
    failed > 0 ? "warn" : "info",
    `Research finished: ${stats.newListings ?? 0} new listings, ${stats.verified ?? 0} verified, ${stats.removedListings ?? 0} removed, ${stats.evidenceStored ?? 0} evidence items.`,
  );
  return {};
};

export const JOB_HANDLERS: Record<JobType, Handler> = {
  discover_ats: discoverAts,
  discover_search: discoverSearch,
  discover_usajobs: discoverUsajobs,
  collect_evidence: collectEvidence,
  verify_listings: verifyStage,
  update_users: updateUsers,
  finalize,
};

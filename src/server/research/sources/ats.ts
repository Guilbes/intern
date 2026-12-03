import { z } from "zod";
import type { AtsProvider, WorkArrangement } from "@/lib/domain/enums";
import { fetchJson } from "@/server/http/safe-fetch";
import { htmlToText } from "../normalize";
import type { FeedResult, RawPosting } from "./types";

/**
 * Readers for the public job-board APIs of hosted applicant-tracking systems.
 * These feeds are published by the employers themselves, which is why a listing
 * present in one counts as "on the official company site".
 */

const TOKEN_PATTERN = /^[a-z0-9][a-z0-9._-]{0,80}$/i;

export function isValidBoardToken(token: string): boolean {
  return TOKEN_PATTERN.test(token);
}

export function boardUrl(provider: AtsProvider, token: string): string {
  switch (provider) {
    case "greenhouse":
      return `https://boards.greenhouse.io/${token}`;
    case "lever":
      return `https://jobs.lever.co/${token}`;
    case "ashby":
      return `https://jobs.ashbyhq.com/${token}`;
  }
}

function feedUrl(provider: AtsProvider, token: string): string {
  const safe = encodeURIComponent(token);
  switch (provider) {
    case "greenhouse":
      return `https://boards-api.greenhouse.io/v1/boards/${safe}/jobs?content=true`;
    case "lever":
      return `https://api.lever.co/v0/postings/${safe}?mode=json`;
    case "ashby":
      return `https://api.ashbyhq.com/posting-api/job-board/${safe}?includeCompensation=true`;
  }
}

function toIso(value: string | number | null | undefined): string | null {
  if (value === null || value === undefined || value === "") return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function arrangementFrom(value: string | null | undefined): WorkArrangement | null {
  const text = (value ?? "").toLowerCase();
  if (text.includes("hybrid")) return "hybrid";
  if (text.includes("remote")) return "remote";
  if (text.includes("on-site") || text.includes("onsite") || text.includes("office")) return "onsite";
  return null;
}

// ---------- Greenhouse ----------

const greenhouseSchema = z.object({
  jobs: z.array(
    z.object({
      id: z.union([z.number(), z.string()]),
      title: z.string(),
      absolute_url: z.string(),
      location: z.object({ name: z.string().nullish() }).nullish(),
      updated_at: z.string().nullish(),
      first_published: z.string().nullish(),
      content: z.string().nullish(),
    }),
  ),
});

export function parseGreenhouseFeed(data: unknown, companyName: string): RawPosting[] {
  return greenhouseSchema.parse(data).jobs.map((job) => ({
    sourceName: "greenhouse",
    sourceType: "company_ats",
    externalId: String(job.id),
    title: job.title.trim(),
    companyName,
    location: job.location?.name?.trim() || null,
    descriptionText: htmlToText(job.content ?? ""),
    hasFullDescription: Boolean(job.content),
    url: job.absolute_url,
    applyUrl: job.absolute_url,
    // first_published is the original posting date; updated_at changes on every edit, so it is only a fallback.
    postedAt: toIso(job.first_published) ?? toIso(job.updated_at),
    postedAtSource: "ats_api",
    deadline: null,
    compensation: null,
    internshipHint: false,
    arrangementHint: arrangementFrom(job.location?.name),
  }));
}

// ---------- Lever ----------

const leverSchema = z.array(
  z.object({
    id: z.string(),
    text: z.string(),
    hostedUrl: z.string(),
    applyUrl: z.string().nullish(),
    createdAt: z.number().nullish(),
    categories: z
      .object({
        commitment: z.string().nullish(),
        location: z.string().nullish(),
        team: z.string().nullish(),
      })
      .nullish(),
    descriptionPlain: z.string().nullish(),
    additionalPlain: z.string().nullish(),
    lists: z.array(z.object({ text: z.string().nullish(), content: z.string().nullish() })).nullish(),
    workplaceType: z.string().nullish(),
    salaryDescriptionPlain: z.string().nullish(),
  }),
);

export function parseLeverFeed(data: unknown, companyName: string): RawPosting[] {
  return leverSchema.parse(data).map((posting) => {
    const lists = (posting.lists ?? [])
      .map((list) => `${list.text ?? ""}\n${htmlToText(list.content ?? "")}`)
      .join("\n\n");
    const description = [posting.descriptionPlain, lists, posting.additionalPlain]
      .filter(Boolean)
      .join("\n\n")
      .trim();
    return {
      sourceName: "lever",
      sourceType: "company_ats",
      externalId: posting.id,
      title: posting.text.trim(),
      companyName,
      location: posting.categories?.location?.trim() || null,
      descriptionText: description,
      hasFullDescription: description.length > 0,
      url: posting.hostedUrl,
      applyUrl: posting.applyUrl ?? posting.hostedUrl,
      postedAt: toIso(posting.createdAt),
      postedAtSource: "ats_api",
      deadline: null,
      compensation: posting.salaryDescriptionPlain?.trim() || null,
      internshipHint: /intern|co-?op/i.test(posting.categories?.commitment ?? ""),
      arrangementHint: arrangementFrom(posting.workplaceType),
    };
  });
}

// ---------- Ashby ----------

const ashbySchema = z.object({
  jobs: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      location: z.string().nullish(),
      employmentType: z.string().nullish(),
      publishedAt: z.string().nullish(),
      jobUrl: z.string(),
      applyUrl: z.string().nullish(),
      descriptionPlain: z.string().nullish(),
      descriptionHtml: z.string().nullish(),
      isRemote: z.boolean().nullish(),
      workplaceType: z.string().nullish(),
      isListed: z.boolean().nullish(),
      compensation: z.object({ compensationTierSummary: z.string().nullish() }).nullish(),
    }),
  ),
});

export function parseAshbyFeed(data: unknown, companyName: string): RawPosting[] {
  return ashbySchema
    .parse(data)
    .jobs.filter((job) => job.isListed !== false)
    .map((job) => {
      const description = (job.descriptionPlain ?? htmlToText(job.descriptionHtml ?? "")).trim();
      return {
        sourceName: "ashby",
        sourceType: "company_ats",
        externalId: job.id,
        title: job.title.trim(),
        companyName,
        location: job.location?.trim() || null,
        descriptionText: description,
        hasFullDescription: description.length > 0,
        url: job.jobUrl,
        applyUrl: job.applyUrl ?? job.jobUrl,
        postedAt: toIso(job.publishedAt),
        postedAtSource: "ats_api",
        deadline: null,
        compensation: job.compensation?.compensationTierSummary?.trim() || null,
        internshipHint: /intern/i.test(job.employmentType ?? ""),
        arrangementHint: job.isRemote ? "remote" : arrangementFrom(job.workplaceType),
      };
    });
}

const PARSERS: Record<AtsProvider, (data: unknown, companyName: string) => RawPosting[]> = {
  greenhouse: parseGreenhouseFeed,
  lever: parseLeverFeed,
  ashby: parseAshbyFeed,
};

/** Read every open posting from a company's official job feed. */
export async function fetchAtsFeed(
  provider: AtsProvider,
  token: string,
  companyName: string,
): Promise<FeedResult> {
  if (!isValidBoardToken(token)) return { status: "error", error: "Invalid board identifier" };
  const response = await fetchJson(feedUrl(provider, token));
  if (!response.ok) {
    if (response.status === 404)
      return { status: "not_found", error: "The company's job board was not found at this address" };
    return { status: "error", error: response.error };
  }
  try {
    return {
      status: "ok",
      postings: PARSERS[provider](response.data, companyName),
      boardUrl: boardUrl(provider, token),
    };
  } catch (error) {
    return {
      status: "error",
      error: `Unexpected feed format: ${error instanceof Error ? error.message.slice(0, 200) : "parse error"}`,
    };
  }
}

/** Display name of a Greenhouse board, used when a company is first discovered through a link. */
export async function fetchGreenhouseBoardName(token: string): Promise<string | null> {
  if (!isValidBoardToken(token)) return null;
  const response = await fetchJson(`https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(token)}`);
  if (!response.ok) return null;
  const parsed = z.object({ name: z.string().min(1) }).safeParse(response.data);
  return parsed.success ? parsed.data.name.trim() : null;
}

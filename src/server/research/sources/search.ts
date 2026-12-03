import "server-only";
import { z } from "zod";
import { env } from "@/lib/env";
import { fetchJson } from "@/server/http/safe-fetch";

export type WebSearchResult = { title: string; url: string; snippet: string; publishedAt: string | null };
export type WebSearchOptions = { maxResults?: number; includeDomains?: string[]; recencyDays?: number };
export type WebSearchResponse = { ok: true; results: WebSearchResult[] } | { ok: false; error: string };

function isoOrNull(value: string | null | undefined): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

const tavilySchema = z.object({
  results: z.array(
    z.object({
      title: z.string().nullish(),
      url: z.string(),
      content: z.string().nullish(),
      published_date: z.string().nullish(),
    }),
  ),
});

export function parseTavilyResponse(data: unknown): WebSearchResult[] {
  return tavilySchema.parse(data).results.map((result) => ({
    title: (result.title ?? "").trim(),
    url: result.url,
    snippet: (result.content ?? "").trim().slice(0, 1200),
    publishedAt: isoOrNull(result.published_date),
  }));
}

const braveSchema = z.object({
  web: z
    .object({
      results: z.array(
        z.object({
          title: z.string().nullish(),
          url: z.string(),
          description: z.string().nullish(),
          page_age: z.string().nullish(),
        }),
      ),
    })
    .nullish(),
});

export function parseBraveResponse(data: unknown): WebSearchResult[] {
  return (braveSchema.parse(data).web?.results ?? []).map((result) => ({
    title: (result.title ?? "").replace(/<[^>]+>/g, "").trim(),
    url: result.url,
    snippet: (result.description ?? "")
      .replace(/<[^>]+>/g, "")
      .trim()
      .slice(0, 1200),
    publishedAt: isoOrNull(result.page_age),
  }));
}

async function searchTavily(
  apiKey: string,
  query: string,
  options: WebSearchOptions,
): Promise<WebSearchResponse> {
  const response = await fetchJson("https://api.tavily.com/search", {
    method: "POST",
    headers: { authorization: `Bearer ${apiKey}` },
    body: {
      query,
      max_results: options.maxResults ?? 10,
      search_depth: "basic",
      ...(options.includeDomains?.length ? { include_domains: options.includeDomains } : {}),
      ...(options.recencyDays ? { days: options.recencyDays, topic: "general" } : {}),
    },
  });
  if (!response.ok) return { ok: false, error: `Tavily search failed: ${response.error}` };
  try {
    return { ok: true, results: parseTavilyResponse(response.data) };
  } catch {
    return { ok: false, error: "Tavily returned an unexpected response" };
  }
}

async function searchBrave(
  apiKey: string,
  query: string,
  options: WebSearchOptions,
): Promise<WebSearchResponse> {
  const siteFilter = options.includeDomains?.length
    ? ` (${options.includeDomains.map((domain) => `site:${domain}`).join(" OR ")})`
    : "";
  const params = new URLSearchParams({
    q: `${query}${siteFilter}`,
    count: String(Math.min(options.maxResults ?? 10, 20)),
  });
  if (options.recencyDays)
    params.set("freshness", options.recencyDays <= 7 ? "pw" : options.recencyDays <= 31 ? "pm" : "py");
  const response = await fetchJson(`https://api.search.brave.com/res/v1/web/search?${params.toString()}`, {
    headers: { "x-subscription-token": apiKey },
  });
  if (!response.ok) return { ok: false, error: `Brave search failed: ${response.error}` };
  try {
    return { ok: true, results: parseBraveResponse(response.data) };
  } catch {
    return { ok: false, error: "Brave returned an unexpected response" };
  }
}

export function isWebSearchConfigured(): boolean {
  const e = env();
  return e.SEARCH_PROVIDER === "brave" ? Boolean(e.BRAVE_SEARCH_API_KEY) : Boolean(e.TAVILY_API_KEY);
}

/** Web search through the configured provider. Returns a clear error when no key is set. */
export async function searchWeb(query: string, options: WebSearchOptions = {}): Promise<WebSearchResponse> {
  const e = env();
  if (e.SEARCH_PROVIDER === "brave") {
    if (!e.BRAVE_SEARCH_API_KEY) return { ok: false, error: "BRAVE_SEARCH_API_KEY is not configured" };
    return searchBrave(e.BRAVE_SEARCH_API_KEY, query, options);
  }
  if (!e.TAVILY_API_KEY) return { ok: false, error: "TAVILY_API_KEY is not configured" };
  return searchTavily(e.TAVILY_API_KEY, query, options);
}

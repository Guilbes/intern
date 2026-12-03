import { z } from "zod";
import { fetchJson } from "@/server/http/safe-fetch";
import type { RawPosting } from "./types";

const descriptorSchema = z.object({
  PositionID: z.string(),
  PositionTitle: z.string(),
  PositionURI: z.string(),
  ApplyURI: z.array(z.string()).nullish(),
  PositionLocationDisplay: z.string().nullish(),
  OrganizationName: z.string().nullish(),
  DepartmentName: z.string().nullish(),
  PublicationStartDate: z.string().nullish(),
  ApplicationCloseDate: z.string().nullish(),
  QualificationSummary: z.string().nullish(),
  PositionRemuneration: z
    .array(
      z.object({
        MinimumRange: z.string().nullish(),
        MaximumRange: z.string().nullish(),
        Description: z.string().nullish(),
      }),
    )
    .nullish(),
  UserArea: z
    .object({
      Details: z
        .object({ JobSummary: z.string().nullish(), MajorDuties: z.array(z.string()).nullish() })
        .nullish(),
    })
    .nullish(),
});

const responseSchema = z.object({
  SearchResult: z.object({
    SearchResultItems: z.array(
      z.object({ MatchedObjectId: z.string(), MatchedObjectDescriptor: descriptorSchema }),
    ),
  }),
});

function isoOrNull(value: string | null | undefined): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function parseUsajobsResponse(data: unknown): RawPosting[] {
  return responseSchema
    .parse(data)
    .SearchResult.SearchResultItems.map(({ MatchedObjectId, MatchedObjectDescriptor: d }) => {
      const pay = d.PositionRemuneration?.[0];
      const description = [
        d.UserArea?.Details?.JobSummary,
        ...(d.UserArea?.Details?.MajorDuties ?? []),
        d.QualificationSummary,
      ]
        .filter(Boolean)
        .join("\n\n");
      const closes = isoOrNull(d.ApplicationCloseDate);
      return {
        sourceName: "usajobs",
        sourceType: "government_board",
        externalId: MatchedObjectId,
        title: d.PositionTitle.trim(),
        companyName: (d.OrganizationName ?? d.DepartmentName ?? "U.S. Federal Government").trim(),
        location: d.PositionLocationDisplay?.trim() || null,
        descriptionText: description,
        hasFullDescription: description.length > 0,
        url: d.PositionURI,
        applyUrl: d.ApplyURI?.[0] ?? d.PositionURI,
        postedAt: isoOrNull(d.PublicationStartDate),
        postedAtSource: "ats_api",
        deadline: closes ? closes.slice(0, 10) : null,
        compensation:
          pay?.MinimumRange && pay.MaximumRange
            ? `$${pay.MinimumRange}–$${pay.MaximumRange} ${pay.Description ?? ""}`.trim()
            : null,
        // The query is restricted to the student hiring path, which is how federal internships are published.
        internshipHint: true,
        arrangementHint: null,
      };
    });
}

/** Federal student / internship postings from the official USAJOBS API. */
export async function searchUsajobs(
  keyword: string,
  credentials: { apiKey: string; userAgent: string },
): Promise<{ ok: true; postings: RawPosting[] } | { ok: false; error: string }> {
  const params = new URLSearchParams({
    Keyword: keyword,
    HiringPath: "student",
    ResultsPerPage: "50",
    SortField: "opendate",
    SortDirection: "Desc",
  });
  const response = await fetchJson(`https://data.usajobs.gov/api/search?${params.toString()}`, {
    headers: {
      Host: "data.usajobs.gov",
      "User-Agent": credentials.userAgent,
      "Authorization-Key": credentials.apiKey,
    },
  });
  if (!response.ok) return { ok: false, error: response.error };
  try {
    return { ok: true, postings: parseUsajobsResponse(response.data) };
  } catch (error) {
    return {
      ok: false,
      error: `Unexpected USAJOBS response: ${error instanceof Error ? error.message.slice(0, 160) : "parse error"}`,
    };
  }
}

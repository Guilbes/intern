import { describe, expect, it } from "vitest";
import {
  buildSearchPlan,
  JOB_BOARD_DOMAINS,
  OFFICIAL_ATS_DOMAINS,
  parseJobBoardTitle,
  resultsToLeads,
} from "@/server/research/leads";
import {
  boardUrl,
  isValidBoardToken,
  parseAshbyFeed,
  parseGreenhouseFeed,
  parseLeverFeed,
} from "@/server/research/sources/ats";
import { parseBraveResponse, parseTavilyResponse } from "@/server/research/sources/search";
import { parseUsajobsResponse } from "@/server/research/sources/usajobs";

describe("official job-board feeds", () => {
  it("reads a Greenhouse feed, preferring the original publication date over the last edit", () => {
    const [posting, undated] = parseGreenhouseFeed(
      {
        jobs: [
          {
            id: 4012345,
            title: " IT Support Intern ",
            absolute_url: "https://boards.greenhouse.io/acme/jobs/4012345",
            location: { name: "Remote - US" },
            updated_at: "2026-11-20T10:00:00-05:00",
            first_published: "2026-10-01T09:00:00-04:00",
            content:
              "&lt;p&gt;Help employees with &lt;strong&gt;Windows&lt;/strong&gt; and Active Directory.&lt;/p&gt;",
          },
          { id: "77", title: "Analyst", absolute_url: "https://boards.greenhouse.io/acme/jobs/77" },
        ],
      },
      "Acme",
    );
    expect(posting).toMatchObject({
      sourceName: "greenhouse",
      sourceType: "company_ats",
      externalId: "4012345",
      title: "IT Support Intern",
      companyName: "Acme",
      location: "Remote - US",
      postedAt: "2026-10-01T13:00:00.000Z",
      postedAtSource: "ats_api",
      arrangementHint: "remote",
      hasFullDescription: true,
    });
    expect(posting?.descriptionText).toContain("Windows");
    expect(posting?.descriptionText).not.toContain("<");
    // A posting with no dates or body is kept, with those facts recorded as unknown rather than guessed.
    expect(undated).toMatchObject({
      postedAt: null,
      location: null,
      hasFullDescription: false,
      descriptionText: "",
    });
  });

  it("reads a Lever feed and takes the internship hint from the commitment field", () => {
    const [posting] = parseLeverFeed(
      [
        {
          id: "abc-123",
          text: "Security Analyst Intern",
          hostedUrl: "https://jobs.lever.co/acme/abc-123",
          applyUrl: "https://jobs.lever.co/acme/abc-123/apply",
          createdAt: Date.UTC(2026, 9, 15),
          categories: { commitment: "Internship", location: "Austin, TX", team: "Security" },
          descriptionPlain: "Monitor alerts in our SIEM.",
          lists: [{ text: "Requirements", content: "<li>Networking fundamentals</li>" }],
          workplaceType: "hybrid",
          salaryDescriptionPlain: "$25/hour",
        },
      ],
      "Acme",
    );
    expect(posting).toMatchObject({
      sourceName: "lever",
      externalId: "abc-123",
      applyUrl: "https://jobs.lever.co/acme/abc-123/apply",
      postedAt: "2026-10-15T00:00:00.000Z",
      internshipHint: true,
      arrangementHint: "hybrid",
      compensation: "$25/hour",
      location: "Austin, TX",
    });
    expect(posting?.descriptionText).toContain("Networking fundamentals");
  });

  it("reads an Ashby feed and skips unlisted jobs", () => {
    const postings = parseAshbyFeed(
      {
        jobs: [
          {
            id: "1",
            title: "Help Desk Intern",
            jobUrl: "https://jobs.ashbyhq.com/acme/1",
            employmentType: "Intern",
            publishedAt: "2026-11-01T00:00:00Z",
            descriptionPlain: "Tickets.",
            isRemote: true,
          },
          { id: "2", title: "Hidden role", jobUrl: "https://jobs.ashbyhq.com/acme/2", isListed: false },
        ],
      },
      "Acme",
    );
    expect(postings).toHaveLength(1);
    expect(postings[0]).toMatchObject({
      externalId: "1",
      internshipHint: true,
      arrangementHint: "remote",
      applyUrl: "https://jobs.ashbyhq.com/acme/1",
    });
  });

  it("rejects feeds that do not have the expected shape instead of storing partial data", () => {
    expect(() => parseGreenhouseFeed({ error: "not found" }, "Acme")).toThrow();
    expect(() => parseLeverFeed({ ok: false }, "Acme")).toThrow();
    expect(() => parseAshbyFeed({ jobs: [{ id: 1 }] }, "Acme")).toThrow();
  });

  it("only accepts simple board identifiers and builds the public board address", () => {
    expect(isValidBoardToken("acme-corp")).toBe(true);
    expect(isValidBoardToken("acme_corp.2")).toBe(true);
    for (const bad of ["", "../etc", "acme/jobs", "acme?x=1", "a b", "-acme", "x".repeat(90)])
      expect(isValidBoardToken(bad), bad).toBe(false);
    expect(boardUrl("greenhouse", "acme")).toBe("https://boards.greenhouse.io/acme");
    expect(boardUrl("lever", "acme")).toBe("https://jobs.lever.co/acme");
    expect(boardUrl("ashby", "acme")).toBe("https://jobs.ashbyhq.com/acme");
  });
});

describe("USAJOBS", () => {
  it("maps a federal posting, including its closing date and pay range", () => {
    const [posting] = parseUsajobsResponse({
      SearchResult: {
        SearchResultItems: [
          {
            MatchedObjectId: "812345600",
            MatchedObjectDescriptor: {
              PositionID: "ABC-26-001",
              PositionTitle: "Student Trainee (Information Technology)",
              PositionURI: "https://www.usajobs.gov/job/812345600",
              ApplyURI: ["https://www.usajobs.gov/job/812345600?apply"],
              PositionLocationDisplay: "Washington, District of Columbia",
              OrganizationName: "Department of Example",
              PublicationStartDate: "2026-11-10T00:00:00.0000",
              ApplicationCloseDate: "2026-12-20T23:59:59.9970",
              QualificationSummary: "Enrolled at least half-time.",
              PositionRemuneration: [
                { MinimumRange: "18.00", MaximumRange: "24.00", Description: "Per Hour" },
              ],
              UserArea: {
                Details: {
                  JobSummary: "Support IT operations.",
                  MajorDuties: ["Reset passwords", "Image laptops"],
                },
              },
            },
          },
        ],
      },
    });
    expect(posting).toMatchObject({
      sourceName: "usajobs",
      sourceType: "government_board",
      externalId: "812345600",
      companyName: "Department of Example",
      deadline: "2026-12-20",
      compensation: "$18.00–$24.00 Per Hour",
      internshipHint: true,
      applyUrl: "https://www.usajobs.gov/job/812345600?apply",
    });
    expect(posting?.descriptionText).toContain("Reset passwords");
  });

  it("returns nothing for an empty result and throws on an unexpected payload", () => {
    expect(parseUsajobsResponse({ SearchResult: { SearchResultItems: [] } })).toEqual([]);
    expect(() => parseUsajobsResponse({ message: "Forbidden" })).toThrow();
  });
});

describe("web search responses", () => {
  it("normalises Tavily results and ignores unparseable dates", () => {
    const results = parseTavilyResponse({
      results: [
        {
          title: " Acme hiring IT Intern ",
          url: "https://example.com/a",
          content: " snippet ",
          published_date: "2026-11-01",
        },
        { title: null, url: "https://example.com/b", content: null, published_date: "sometime" },
      ],
    });
    expect(results).toEqual([
      {
        title: "Acme hiring IT Intern",
        url: "https://example.com/a",
        snippet: "snippet",
        publishedAt: "2026-11-01T00:00:00.000Z",
      },
      { title: "", url: "https://example.com/b", snippet: "", publishedAt: null },
    ]);
  });

  it("strips markup from Brave results and tolerates a missing web section", () => {
    expect(
      parseBraveResponse({
        web: {
          results: [
            {
              title: "<strong>IT</strong> Intern",
              url: "https://example.com",
              description: "Join <b>Acme</b>",
            },
          ],
        },
      }),
    ).toEqual([{ title: "IT Intern", url: "https://example.com", snippet: "Join Acme", publishedAt: null }]);
    expect(parseBraveResponse({})).toEqual([]);
  });
});

describe("search planning and leads", () => {
  it("searches official careers systems before job boards and institutional boards", () => {
    const plan = buildSearchPlan("cybersecurity", 2027);
    expect(plan.map((item) => item.purpose)).toEqual(["official", "official", "job_board", "institutional"]);
    expect(plan[0]?.includeDomains).toEqual(OFFICIAL_ATS_DOMAINS);
    expect(plan[2]?.includeDomains).toEqual(JOB_BOARD_DOMAINS);
    expect(plan.every((item) => item.query.includes("2027"))).toBe(true);
    expect(plan[3]?.query).toMatch(/site:\.edu OR site:\.gov/);
  });

  it("parses the title formats of each supported job board", () => {
    expect(
      parseJobBoardTitle("www.linkedin.com", "Acme hiring IT Support Intern in Austin, TX | LinkedIn"),
    ).toEqual({ companyName: "Acme", title: "IT Support Intern", location: "Austin, TX" });
    expect(parseJobBoardTitle("www.indeed.com", "Help Desk Intern - Globex - Remote | Indeed.com")).toEqual({
      title: "Help Desk Intern",
      companyName: "Globex",
      location: "Remote",
    });
    expect(parseJobBoardTitle("wellfound.com", "Security Intern at Initech • Remote | Wellfound")).toEqual({
      title: "Security Intern",
      companyName: "Initech",
      location: "Remote",
    });
    expect(parseJobBoardTitle("careers.example.edu", "Network Intern - Example University")).toEqual({
      title: "Network Intern",
      companyName: "Example University",
      location: null,
    });
  });

  it("skips titles it cannot parse rather than guessing a company", () => {
    expect(
      parseJobBoardTitle("www.linkedin.com", "5,000+ IT Intern jobs in United States | LinkedIn"),
    ).toBeNull();
    expect(parseJobBoardTitle("www.indeed.com", "Indeed.com")).toBeNull();
    expect(parseJobBoardTitle("blog.example.com", "How to get an internship - Tips")).toBeNull();
    expect(
      parseJobBoardTitle("blog.example.com", "IT Internship Interview Questions - CareerSite"),
    ).toBeNull();
    expect(
      parseJobBoardTitle("blog.example.com", "Top 10 Cybersecurity Internships | Example Blog"),
    ).toBeNull();
    expect(parseJobBoardTitle("example.com", "Is a help desk internship worth it? - Forum")).toBeNull();
  });

  it("turns results into leads: official boards become feed lookups, search pages are dropped, duplicates collapse", () => {
    const leads = resultsToLeads([
      {
        title: "IT Intern",
        url: "https://boards.greenhouse.io/acme/jobs/123?gh_src=abc",
        snippet: "",
        publishedAt: null,
      },
      {
        title: "IT Intern",
        url: "https://boards.greenhouse.io/acme/jobs/123",
        snippet: "",
        publishedAt: null,
      },
      {
        title: "Globex hiring Help Desk Intern in Remote | LinkedIn",
        url: "https://www.linkedin.com/jobs/view/999",
        snippet: "Apply now",
        publishedAt: "2026-11-01T00:00:00.000Z",
      },
      {
        title: "IT Intern jobs | Indeed.com",
        url: "https://www.indeed.com/jobs?q=it+intern",
        snippet: "",
        publishedAt: null,
      },
      {
        title: "Globex hiring Senior Director in Remote | LinkedIn",
        url: "https://www.linkedin.com/jobs/view/1000",
        snippet: "",
        publishedAt: null,
      },
      {
        title: "Student Network Intern - State University",
        url: "https://jobs.state.edu/postings/55",
        snippet: "",
        publishedAt: null,
      },
      { title: "broken", url: "not a url", snippet: "", publishedAt: null },
    ]);
    expect(leads).toHaveLength(3);
    expect(leads[0]).toMatchObject({
      kind: "ats",
      ats: { provider: "greenhouse", boardToken: "acme", jobId: "123" },
    });
    expect(leads[1]).toMatchObject({
      kind: "posting",
      sourceName: "linkedin",
      sourceType: "job_board",
      companyName: "Globex",
      title: "Help Desk Intern",
      publishedAt: "2026-11-01T00:00:00.000Z",
    });
    expect(leads[2]).toMatchObject({
      kind: "posting",
      sourceType: "university_board",
      companyName: "State University",
    });
  });
});

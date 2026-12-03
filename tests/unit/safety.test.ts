import { describe, expect, it } from "vitest";
import { safeNextPath } from "@/lib/safe-redirect";
import { isPublicAddress, validateOutboundUrl } from "@/server/http/safe-fetch";
import { classifyEvidenceHeuristically } from "@/server/verification/evidence";
import { assessEvidenceConfidence } from "@/server/verification/evidence-rules";

describe("outbound request safety", () => {
  it("treats loopback, private, link-local and metadata addresses as non-public", () => {
    for (const address of [
      "127.0.0.1",
      "10.1.2.3",
      "172.16.0.1",
      "172.31.255.255",
      "192.168.1.1",
      "169.254.169.254",
      "0.0.0.0",
      "100.64.0.1",
      "::1",
      "::",
      "fc00::1",
      "fd12:3456::1",
      "fe80::1",
      "ff02::1",
      "::ffff:127.0.0.1",
      "::ffff:10.0.0.1",
    ]) {
      expect(isPublicAddress(address), address).toBe(false);
    }
    for (const address of ["8.8.8.8", "1.1.1.1", "172.32.0.1", "2606:4700:4700::1111", "::ffff:8.8.8.8"]) {
      expect(isPublicAddress(address), address).toBe(true);
    }
    expect(isPublicAddress("not-an-ip")).toBe(false);
  });

  it("only allows plain http(s) URLs to public hosts on standard ports", () => {
    for (const url of [
      "https://boards.greenhouse.io/acme",
      "http://example.com/jobs",
      "https://example.com:443/x",
    ])
      expect(validateOutboundUrl(url), url).toHaveProperty("url");
    for (const url of [
      "ftp://example.com/file",
      "file:///etc/passwd",
      "javascript:alert(1)",
      "https://user:secret@example.com/",
      "https://example.com:8443/",
      "http://localhost/admin",
      "http://service.internal/",
      "http://printer.local/",
      "http://127.0.0.1/",
      "http://169.254.169.254/latest/meta-data/",
      "http://[::1]/",
      "http://10.0.0.5/",
      "not a url",
    ]) {
      expect(validateOutboundUrl(url), url).toHaveProperty("error");
    }
  });
});

describe("post-sign-in redirects", () => {
  it("keeps in-app paths", () => {
    expect(safeNextPath("/internships?tier=verified_active_posting")).toBe(
      "/internships?tier=verified_active_posting",
    );
    expect(safeNextPath("/applications/123")).toBe("/applications/123");
  });

  it("falls back for anything that could leave the site", () => {
    for (const value of [
      null,
      undefined,
      "",
      "https://evil.example",
      "//evil.example",
      "/\\evil.example",
      "javascript:alert(1)",
      "dashboard",
      "/ok\nSet-Cookie: x=1",
    ]) {
      expect(safeNextPath(value), String(value)).toBe("/dashboard");
    }
    expect(safeNextPath("https://evil.example", "/resumes")).toBe("/resumes");
  });
});

describe("heuristic evidence classification (used when no AI model is configured)", () => {
  const classify = (title: string, snippet: string, url = "https://news.example.com/story") =>
    classifyEvidenceHeuristically("Acme Corp", { title, snippet, url });

  it("ignores pages that do not mention the company at all", () => {
    expect(
      classifyEvidenceHeuristically("Acme Corp", {
        title: "Globex welcomes its summer interns",
        snippet: "A great class of interns joined Globex.",
        url: "https://globex.example/news",
      }),
    ).toBeNull();
  });

  it("recognises an intern welcome announcement as an explicit hire statement", () => {
    const result = classify(
      "Acme Corp welcomes 2026 summer interns",
      "We are excited to welcome our intern class to the Austin office.",
    );
    expect(result).toMatchObject({
      type: "intern_welcome_announcement",
      explicitHireStatement: true,
      mentionsInternsOrEntryLevel: true,
    });
    expect(result?.demonstrates).toContain("Acme Corp");
  });

  it("treats a personal post as a profile update and says it does not show how the person was hired", () => {
    const result = classify(
      "Jordan on LinkedIn",
      "I'm happy to share that I started a new position as an IT Intern at Acme Corp!",
      "https://www.linkedin.com/posts/jordan_activity-123",
    );
    expect(result).toMatchObject({ type: "employee_profile_update", explicitHireStatement: true });
    expect(result?.demonstrates).toContain("does not show how they were hired");
  });

  it("classifies program pages, campus recruiting and hiring posts as recruiting activity, never as a hire", () => {
    expect(
      classify("Acme Corp Early Careers", "Learn about the Acme Corp internship program for students."),
    ).toMatchObject({ type: "internship_program_page", explicitHireStatement: false });
    expect(
      classify(
        "Career fair",
        "Acme Corp will attend the fall career fair to meet students seeking internships.",
      ),
    ).toMatchObject({ type: "university_recruiting", explicitHireStatement: false });
    expect(
      classify("Acme Corp careers", "We're hiring interns for summer 2027. Applications are now open."),
    ).toMatchObject({ type: "hiring_update", explicitHireStatement: false });
  });

  it("returns nothing for generic company news", () => {
    expect(classify("Acme Corp reports quarterly earnings", "Revenue grew 12% year over year.")).toBeNull();
    expect(classify("Acme Corp is hiring", "We're hiring a Senior Staff Engineer.")).toBeNull();
  });

  it("never lets a keyword-only classification reach high confidence", () => {
    const now = new Date("2026-12-01T00:00:00Z");
    const facts = {
      type: "intern_welcome_announcement",
      isOfficialSource: true,
      explicitHireStatement: true,
      mentionsInternsOrEntryLevel: true,
      publishedAt: new Date("2026-11-15T00:00:00Z"),
      now,
    } as const;
    const confidence = assessEvidenceConfidence({ ...facts, method: "heuristic" });
    // The same facts from a model that read the page may reach high; keywords alone may not.
    expect(assessEvidenceConfidence({ ...facts, method: "llm" })).toBe("high");
    expect(confidence).not.toBe("high");
  });
});

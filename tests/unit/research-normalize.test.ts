import { describe, expect, it } from "vitest";
import { findSkillsInText, resolveSkill, skillKey } from "@/lib/skills/match";
import { SKILL_TAXONOMY } from "@/lib/skills/taxonomy";
import {
  buildDedupeKey,
  canonicalizeUrl,
  classifyCategory,
  detectArrangement,
  htmlToText,
  isInternshipTitle,
  normalizeCompanyName,
  normalizeTitle,
  parseAtsUrl,
} from "@/server/research/normalize";
import { extractRequirementsHeuristically, splitRequirementSections } from "@/server/research/requirements";

describe("skill taxonomy", () => {
  it("has unique slugs, valid resource links and no alias claimed by two skills", () => {
    const slugs = SKILL_TAXONOMY.map((skill) => skill.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    const owners = new Map<string, string>();
    for (const skill of SKILL_TAXONOMY) {
      expect(skill.slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(skill.resources.length).toBeGreaterThan(0);
      for (const resource of skill.resources) expect(resource.url).toMatch(/^https:\/\//);
      for (const alias of skill.aliases) {
        const key = alias.toLowerCase();
        expect(owners.get(key) ?? skill.slug, `alias "${alias}"`).toBe(skill.slug);
        owners.set(key, skill.slug);
      }
    }
  });

  it("covers every skill category", () => {
    expect(new Set(SKILL_TAXONOMY.map((skill) => skill.category)).size).toBe(8);
  });
});

describe("skill matching", () => {
  it("respects token boundaries for short and symbol-heavy names", () => {
    expect(findSkillsInText("Experience with JavaScript and C#")).toEqual(
      expect.arrayContaining(["javascript", "csharp"]),
    );
    expect(findSkillsInText("Experience with JavaScript")).not.toContain("java");
    expect(findSkillsInText("Java and C++ coursework")).toEqual(expect.arrayContaining(["java", "c-cpp"]));
    expect(findSkillsInText("digital transformation")).not.toContain("git");
    expect(findSkillsInText("Cisco IOS routers")).not.toContain("ios-android");
  });

  it("finds multi-word aliases across line breaks and resolves free-form names", () => {
    expect(findSkillsInText("Knowledge of Active\nDirectory and Office 365")).toEqual(
      expect.arrayContaining(["active-directory", "microsoft-365"]),
    );
    expect(resolveSkill("Splunk")).toBe("siem");
    expect(resolveSkill(" PowerShell ")).toBe("powershell");
    expect(resolveSkill("Underwater basket weaving")).toBeNull();
    expect(skillKey("Rust")).toBe("custom:rust");
  });
});

describe("normalization and identity", () => {
  it("normalizes company names and titles so reposts compare equal", () => {
    expect(normalizeCompanyName("The Acme Corporation, Inc.")).toBe("acme");
    expect(normalizeCompanyName("AT&T")).toBe("at and t");
    expect(normalizeTitle("IT Support Internship - Summer 2027")).toBe(
      normalizeTitle("IT Support Intern (Summer 2026)"),
    );
    expect(normalizeTitle("Security Analyst Co-op")).toBe("security analyst coop");
  });

  it("recognises internship titles without matching look-alikes", () => {
    expect(isInternshipTitle("Help Desk Intern")).toBe(true);
    expect(isInternshipTitle("Cybersecurity Co-op, Fall")).toBe(true);
    expect(isInternshipTitle("Student Technician - IT")).toBe(true);
    expect(isInternshipTitle("Internal Tools Engineer")).toBe(false);
    expect(isInternshipTitle("International Sales Manager")).toBe(false);
  });

  it("assigns the most specific category and rejects out-of-scope roles", () => {
    expect(classifyCategory("GRC Analyst Intern")).toBe("grc");
    expect(classifyCategory("IT Risk Management Intern")).toBe("it_risk_management");
    expect(classifyCategory("SOC Analyst Intern")).toBe("security_analyst");
    expect(classifyCategory("Cybersecurity Intern")).toBe("cybersecurity");
    expect(classifyCategory("Help Desk Intern")).toBe("help_desk");
    expect(classifyCategory("Technical Support Engineer Intern")).toBe("technical_support");
    expect(classifyCategory("IT Support Intern")).toBe("it_support");
    expect(classifyCategory("Network Engineer Intern")).toBe("network_administration");
    expect(classifyCategory("Systems Administrator Intern")).toBe("systems_administration");
    expect(classifyCategory("Information Technology Intern")).toBe("information_technology");
    expect(classifyCategory("Software Engineer Intern")).toBe("computer_science");
    expect(classifyCategory("Marketing Intern")).toBeNull();
    expect(classifyCategory("Summer Intern", "You will join our help desk team supporting employees.")).toBe(
      "help_desk",
    );
  });

  it("parses hosted ATS links", () => {
    expect(parseAtsUrl("https://boards.greenhouse.io/acme/jobs/4012345?gh_src=abc")).toEqual({
      provider: "greenhouse",
      boardToken: "acme",
      jobId: "4012345",
    });
    expect(parseAtsUrl("https://job-boards.greenhouse.io/Acme/jobs/77")).toMatchObject({
      boardToken: "acme",
      jobId: "77",
    });
    expect(parseAtsUrl("https://jobs.lever.co/acme/0a1b2c3d-0000-1111-2222-333344445555/apply")).toEqual({
      provider: "lever",
      boardToken: "acme",
      jobId: "0a1b2c3d-0000-1111-2222-333344445555",
    });
    expect(parseAtsUrl("https://jobs.ashbyhq.com/Acme/abc-123")).toEqual({
      provider: "ashby",
      boardToken: "acme",
      jobId: "abc-123",
    });
    expect(parseAtsUrl("https://www.linkedin.com/jobs/view/1")).toBeNull();
    expect(parseAtsUrl("not a url")).toBeNull();
  });

  it("canonicalizes URLs and builds stable dedupe keys", () => {
    expect(canonicalizeUrl("https://WWW.Example.com/jobs/1/?utm_source=x&b=2&a=1#apply")).toBe(
      "https://example.com/jobs/1?a=1&b=2",
    );
    expect(canonicalizeUrl("javascript:alert(1)")).toBeNull();
    const ats = { provider: "greenhouse" as const, boardToken: "acme", jobId: "1" };
    expect(buildDedupeKey({ ats, companyName: "Acme", title: "A", location: null })).toBe(
      "ats:greenhouse:acme:1",
    );
    expect(
      buildDedupeKey({ companyName: "Acme Inc.", title: "IT Intern - Summer 2027", location: "Austin, TX" }),
    ).toBe(buildDedupeKey({ companyName: "ACME", title: "IT Internship (2026)", location: "Austin TX" }));
  });

  it("detects work arrangement and converts HTML to text", () => {
    expect(detectArrangement("Remote - US")).toBe("remote");
    expect(detectArrangement("New York, NY", "This is a hybrid role.")).toBe("hybrid");
    expect(detectArrangement("Austin, TX")).toBe("onsite");
    expect(detectArrangement(null)).toBe("unknown");
    expect(
      htmlToText("&lt;p&gt;Hello &amp;amp; welcome&lt;/p&gt;&lt;ul&gt;&lt;li&gt;One&lt;/li&gt;&lt;/ul&gt;"),
    ).toBe("Hello & welcome\n\n- One");
    expect(htmlToText("<script>alert(1)</script><p>Safe</p>")).toBe("Safe");
  });
});

describe("requirement extraction", () => {
  const description = [
    "About the role",
    "Join our IT team for the summer.",
    "Requirements",
    "- Currently pursuing a bachelor's degree in Information Technology or related field",
    "- Experience troubleshooting Windows 10 and Active Directory",
    "- 1+ years of customer service experience",
    "- CompTIA A+ required",
    "Preferred qualifications",
    "- PowerShell scripting",
    "- Network+ certification",
    "- Coursework in networking fundamentals",
    "Applicants must be authorized to work in the U.S. without sponsorship.",
  ].join("\n");

  it("separates required from preferred sections", () => {
    const sections = splitRequirementSections(description);
    expect(sections.required).toContain("Active Directory");
    expect(sections.preferred).toContain("PowerShell");
    expect(sections.required).not.toContain("PowerShell");
  });

  it("extracts skills, education, experience, certifications and eligibility", () => {
    const req = extractRequirementsHeuristically(description);
    expect(req.requiredSkills).toEqual(
      expect.arrayContaining(["troubleshooting", "windows", "active-directory", "customer-service"]),
    );
    expect(req.preferredSkills).toEqual(expect.arrayContaining(["powershell"]));
    expect(req.requiredSkills).not.toContain("powershell");
    expect(req.educationLevel).toBe("bachelor");
    expect(req.educationFields).toEqual(expect.arrayContaining(["Information Technology", "Related field"]));
    expect(req.enrollmentRequired).toBe(true);
    expect(req.minExperienceYears).toBe(1);
    expect(req.requiredCertifications).toEqual(["CompTIA A+"]);
    expect(req.preferredCertifications).toEqual(["CompTIA Network+"]);
    expect(req.sponsorshipAvailable).toBe(false);
    expect(req.citizenshipRequired).toBeNull();
  });

  it("treats inline 'a plus' sentences as preferred when there are no headings", () => {
    const req = extractRequirementsHeuristically("You know Linux and Python.\nSplunk experience is a plus.");
    expect(req.requiredSkills).toEqual(expect.arrayContaining(["linux", "python"]));
    expect(req.preferredSkills).toEqual(["siem"]);
  });

  it("returns empty requirements for empty text", () => {
    expect(extractRequirementsHeuristically("  ").requiredSkills).toEqual([]);
  });
});

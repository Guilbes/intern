import { describe, expect, it } from "vitest";
import { parseRequirements, parseResumeProfile, type ListingRequirements } from "@/lib/domain/schemas";
import {
  buildCandidateProfile,
  estimateExperienceYears,
  parseLooseDate,
  type UserPreferences,
} from "@/server/matching/candidate";
import { computeMatch, MATCH_WEIGHTS, type MatchListing } from "@/server/matching/score";

const NOW = new Date("2026-12-01T00:00:00Z");

const resume = parseResumeProfile({
  contact: { name: "Sam Student", email: "sam@example.edu", location: "Austin, TX" },
  technicalSkills: ["Troubleshooting", "Active Directory", "TCP/IP"],
  programmingLanguages: ["Python"],
  operatingSystems: ["Windows 11", "Ubuntu"],
  tools: ["ServiceNow"],
  certifications: [{ name: "CompTIA A+" }],
  projects: [
    {
      name: "Home lab",
      description: "Built an Active Directory domain",
      technologies: ["Windows Server", "PowerShell"],
    },
  ],
  experience: [
    {
      title: "IT Help Desk Assistant",
      organization: "State University",
      startDate: "Sep 2025",
      endDate: "Present",
      highlights: [],
    },
  ],
  education: [
    {
      institution: "State University",
      degree: "B.S.",
      field: "Information Technology",
      graduationDate: "May 2028",
    },
  ],
  coursework: ["Networking Fundamentals", "Intro to Cybersecurity"],
});

const preferences: UserPreferences = {
  degreeLevel: "bachelor",
  major: "Information Technology",
  graduationDate: "2028-05-15",
  location: "Austin, TX",
  preferredLocations: ["Austin, TX"],
  preferredArrangements: ["remote", "hybrid", "onsite"],
  workAuthorization: "us_citizen",
};

const candidate = buildCandidateProfile(
  resume,
  "Provided customer service to 40 students per week.",
  preferences,
  NOW,
);

function listing(
  requirements: Partial<ListingRequirements>,
  overrides: Partial<MatchListing> = {},
): MatchListing {
  return {
    title: "IT Support Intern",
    companyName: "Acme",
    category: "it_support",
    location: "Austin, TX",
    arrangement: "onsite",
    requirements: parseRequirements(requirements),
    ...overrides,
  };
}

describe("candidate profile", () => {
  it("parses loose dates and merges overlapping experience", () => {
    expect(parseLooseDate("Jun 2024", NOW)?.toISOString().slice(0, 7)).toBe("2024-06");
    expect(parseLooseDate("06/2024", NOW)?.toISOString().slice(0, 7)).toBe("2024-06");
    expect(parseLooseDate("Present", NOW)).toBe(NOW);
    expect(parseLooseDate("sometime", NOW)).toBeNull();
    const years = estimateExperienceYears(
      [
        { title: "A", organization: null, startDate: "Jan 2024", endDate: "Jan 2025", highlights: [] },
        { title: "B", organization: null, startDate: "Jul 2024", endDate: "Jan 2025", highlights: [] },
        { title: "C", organization: null, startDate: null, endDate: null, highlights: [] },
      ],
      NOW,
    );
    expect(years).toBe(1);
  });

  it("collects skills from every section, certifications, projects and resume text", () => {
    for (const key of [
      "troubleshooting",
      "active-directory",
      "python",
      "windows",
      "linux",
      "ticketing-systems",
      "comptia-a-plus",
      "powershell",
      "customer-service",
    ]) {
      expect(candidate.skillKeys.has(key), key).toBe(true);
    }
    expect(candidate.projectSkillKeys.has("windows-server")).toBe(true);
    expect(candidate.educationLevel).toBe("bachelor");
  });
});

describe("computeMatch", () => {
  it("weights add up to 100", () => {
    expect(Object.values(MATCH_WEIGHTS).reduce((a, b) => a + b, 0)).toBe(100);
  });

  it("scores a well-matched listing as strong and lists what matched", () => {
    const result = computeMatch(
      listing({
        requiredSkills: ["troubleshooting", "windows", "active-directory"],
        preferredSkills: ["powershell"],
        educationLevel: "bachelor",
        educationFields: ["Information Technology"],
        enrollmentRequired: true,
      }),
      candidate,
      NOW,
    );
    expect(result.verdict).toBe("strong");
    expect(result.score).toBeGreaterThanOrEqual(90);
    expect(result.missingRequiredSkills).toEqual([]);
    expect(result.matchedRequiredSkills).toHaveLength(3);
    expect(result.qualificationsMet.map((q) => q.label)).toContain("Currently enrolled student");
    expect(result.components.reduce((sum, c) => sum + c.weight, 0)).toBeGreaterThanOrEqual(98);
  });

  it("does not reject a listing because preferred qualifications are missing", () => {
    const base = { requiredSkills: ["troubleshooting", "windows"], educationLevel: "bachelor" as const };
    const without = computeMatch(listing(base), candidate, NOW);
    const withMissingPreferred = computeMatch(
      listing({
        ...base,
        preferredSkills: ["Kubernetes", "Terraform", "Splunk"],
        preferredCertifications: ["CISSP"],
      }),
      candidate,
      NOW,
    );
    expect(withMissingPreferred.verdict).not.toBe("poor");
    expect(without.score - withMissingPreferred.score).toBeLessThanOrEqual(25);
    expect(withMissingPreferred.missingPreferredSkills).toHaveLength(3);
    expect(withMissingPreferred.qualificationsUnmet.every((q) => q.level === "preferred")).toBe(true);
  });

  it("penalises missing required skills more than missing preferred ones", () => {
    const missingRequired = computeMatch(
      listing({ requiredSkills: ["Kubernetes", "Terraform"], preferredSkills: ["windows"] }),
      candidate,
      NOW,
    );
    const missingPreferred = computeMatch(
      listing({ requiredSkills: ["windows"], preferredSkills: ["Kubernetes", "Terraform"] }),
      candidate,
      NOW,
    );
    expect(missingRequired.score).toBeLessThan(missingPreferred.score);
    expect(missingRequired.recommendations[0]).toMatch(/required skill/);
  });

  it("reports unmet eligibility rules and unknowns honestly", () => {
    const needsSponsorship = buildCandidateProfile(
      resume,
      "",
      { ...preferences, workAuthorization: "visa_requires_sponsorship" },
      NOW,
    );
    const result = computeMatch(
      listing({ requiredSkills: ["windows"], citizenshipRequired: true, sponsorshipAvailable: false }),
      needsSponsorship,
      NOW,
    );
    expect(result.qualificationsUnmet.map((q) => q.label)).toEqual(
      expect.arrayContaining(["U.S. citizenship required", "No visa sponsorship offered"]),
    );
    const unknown = buildCandidateProfile(resume, "", { ...preferences, workAuthorization: null }, NOW);
    const unknownResult = computeMatch(
      listing({ requiredSkills: ["windows"], citizenshipRequired: true }),
      unknown,
      NOW,
    );
    expect(unknownResult.qualificationsUnmet[0]?.detail).toMatch(/not set/);
  });

  it("falls back to typical category skills, clearly labelled, when a listing states none", () => {
    const result = computeMatch(listing({}), candidate, NOW);
    expect(result.components.find((c) => c.key === "preferredSkills")?.label).toMatch(/Typical skills/);
    expect(result.explanation).toMatch(/does not state required skills/);
    expect(result.matchedPreferredSkills).toEqual([]);
  });

  it("accounts for location and arrangement preferences", () => {
    const requirements = { requiredSkills: ["windows"] };
    const local = computeMatch(listing(requirements), candidate, NOW);
    const elsewhere = computeMatch(listing(requirements, { location: "Boston, MA" }), candidate, NOW);
    const remoteOnly = buildCandidateProfile(
      resume,
      "",
      { ...preferences, preferredArrangements: ["remote"] },
      NOW,
    );
    expect(elsewhere.score).toBeLessThan(local.score);
    expect(
      computeMatch(listing(requirements), remoteOnly, NOW).components.find((c) => c.key === "location")
        ?.explanation,
    ).toMatch(/not among your preferred/);
  });

  it("stays within 0–100 for an empty resume", () => {
    const empty = buildCandidateProfile(
      parseResumeProfile({}),
      "",
      {
        degreeLevel: null,
        major: null,
        graduationDate: null,
        location: null,
        preferredLocations: [],
        preferredArrangements: [],
        workAuthorization: null,
      },
      NOW,
    );
    const result = computeMatch(
      listing({
        requiredSkills: ["windows", "linux"],
        educationLevel: "bachelor",
        minExperienceYears: 2,
        requiredCertifications: ["CompTIA A+"],
      }),
      empty,
      NOW,
    );
    expect(result.score).toBeGreaterThanOrEqual(0);
    expect(result.score).toBeLessThan(35);
    expect(result.verdict).toBe("poor");
  });
});

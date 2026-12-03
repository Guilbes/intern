import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildSkillSeedSql, SKILL_SEED_MIGRATION } from "@/lib/skills/seed";
import { answerPreset, PRESET_KEYS, PRESET_QUESTIONS } from "@/server/assistant/answers";
import type { AssistantContext, AssistantMatch } from "@/server/assistant/context";
import {
  importanceFor,
  priorityScore,
  recommendationReason,
  recommendSkills,
  type RoadmapSkill,
} from "@/server/roadmap/priorities";

function skill(overrides: Partial<RoadmapSkill> = {}): RoadmapSkill {
  const base: RoadmapSkill = {
    id: "id",
    slug: "active-directory",
    name: "Active Directory",
    category: "operating_systems",
    difficulty: "intermediate",
    resources: [],
    requiredCount: 0,
    preferredCount: 0,
    listingCount: 0,
    importance: "none",
    status: "not_started",
    proficiency: 0,
    onResume: false,
    notes: null,
    linkedProjects: [],
    priority: 0,
  };
  const merged = { ...base, ...overrides };
  return { ...merged, priority: overrides.priority ?? priorityScore(merged) };
}

describe("roadmap priorities", () => {
  it("derives importance from the share of listings asking for a skill", () => {
    expect(importanceFor(0, 40)).toBe("none");
    expect(importanceFor(5, 0)).toBe("none");
    expect(importanceFor(3, 40)).toBe("low");
    expect(importanceFor(4, 40)).toBe("medium");
    expect(importanceFor(10, 40)).toBe("high");
  });

  it("never recommends a skill nobody asks for, or one the user already has", () => {
    expect(
      priorityScore({
        requiredCount: 0,
        preferredCount: 0,
        difficulty: "beginner",
        status: "not_started",
        onResume: false,
      }),
    ).toBe(0);
    expect(
      priorityScore({
        requiredCount: 9,
        preferredCount: 3,
        difficulty: "beginner",
        status: "not_started",
        onResume: true,
      }),
    ).toBe(0);
    expect(
      priorityScore({
        requiredCount: 9,
        preferredCount: 3,
        difficulty: "beginner",
        status: "completed",
        onResume: false,
      }),
    ).toBe(0);
  });

  it("weights required demand above preferred, easier skills above harder, and boosts skills in progress", () => {
    const required = priorityScore({
      requiredCount: 4,
      preferredCount: 0,
      difficulty: "intermediate",
      status: "not_started",
      onResume: false,
    });
    const preferred = priorityScore({
      requiredCount: 0,
      preferredCount: 4,
      difficulty: "intermediate",
      status: "not_started",
      onResume: false,
    });
    expect(required).toBe(4);
    expect(preferred).toBe(2);
    const easy = priorityScore({
      requiredCount: 4,
      preferredCount: 0,
      difficulty: "beginner",
      status: "not_started",
      onResume: false,
    });
    const hard = priorityScore({
      requiredCount: 4,
      preferredCount: 0,
      difficulty: "advanced",
      status: "not_started",
      onResume: false,
    });
    expect(easy).toBeGreaterThan(required);
    expect(hard).toBeLessThan(required);
    expect(
      priorityScore({
        requiredCount: 4,
        preferredCount: 0,
        difficulty: "intermediate",
        status: "learning",
        onResume: false,
      }),
    ).toBeGreaterThan(required);
  });

  it("orders recommendations by priority and explains each one with real counts", () => {
    const skills = [
      skill({ name: "Linux", slug: "linux", requiredCount: 2, listingCount: 2 }),
      skill({ name: "Active Directory", requiredCount: 6, preferredCount: 2, listingCount: 8 }),
      skill({ name: "Unrequested", slug: "x" }),
      skill({ name: "Already have", slug: "y", requiredCount: 20, listingCount: 20, onResume: true }),
    ];
    const recommended = recommendSkills(skills);
    expect(recommended.map((item) => item.name)).toEqual(["Active Directory", "Linux"]);
    expect(recommendationReason(recommended[0]!, 20)).toBe(
      "Requested by 8 of 20 active internships in your categories (40%), required in 6, intermediate difficulty.",
    );
  });
});

describe("skill catalogue seed", () => {
  it("matches the committed migration, so the database and the code agree on the skill list", () => {
    expect(readFileSync(SKILL_SEED_MIGRATION, "utf8")).toBe(buildSkillSeedSql());
  });
});

const match: AssistantMatch = {
  listingId: "11111111-1111-4111-8111-111111111111",
  title: "IT Support Intern",
  company: "Acme",
  matchScore: 74,
  verificationScore: 82,
  verificationTier: "Verified active job posting",
  deadline: null,
  applied: false,
  missingRequiredSkills: ["Active Directory"],
  missingPreferredSkills: ["PowerShell"],
  matchedRequiredSkills: ["Windows"],
  components: [
    { label: "Required skills", earned: 20, weight: 40, explanation: "1 of 2 required skills found." },
  ],
  recommendations: ["Add a project that shows Active Directory administration."],
  explanation: "You have 1 of 2 required skills.",
};

function context(overrides: Partial<AssistantContext> = {}): AssistantContext {
  return {
    generatedAt: "2026-12-01T00:00:00.000Z",
    profile: {
      name: "Jordan",
      school: null,
      major: null,
      graduationDate: null,
      careerGoal: null,
      strongMatchThreshold: 70,
    },
    resume: {
      label: "Fall 2026",
      uploadedAt: "2026-11-01T00:00:00.000Z",
      skills: ["Windows"],
      certifications: [],
      experience: [],
      projects: [],
      completeness: 62,
      missing: ["Summary: No summary section was found."],
      recommendations: ["Quantify at least three bullet points."],
    },
    overview: {
      totals: {
        newListings: 2,
        activeListings: 12,
        verifiedListings: 5,
        matchingListings: 1,
        expiredThisWeek: 0,
      },
      applyNext: [
        {
          id: match.listingId,
          title: match.title,
          company: match.company,
          category: "IT Support",
          verificationScore: 82,
          tier: match.verificationTier,
          matchScore: 74,
          reason: "Match 74/100 and verified active job posting (verification 82/100).",
        },
      ],
      companiesWithEvidence: [],
      topSkills: [
        { name: "Windows", slug: "windows", listingCount: 9, haveIt: true },
        { name: "Active Directory", slug: "active-directory", listingCount: 7, haveIt: false },
      ],
      recommendedSkills: [
        {
          name: "Active Directory",
          slug: "active-directory",
          reason:
            "Requested by 7 of 12 active internships in your categories (58%), required in 5, intermediate difficulty.",
        },
      ],
      notes: [],
    },
    matches: [match],
    applications: [],
    skillsInProgress: [],
    goals: [],
    focus: null,
    ...overrides,
  };
}

describe("assistant answers without an AI model", () => {
  it("has an answer for every built-in question, each labelled as computed from stored data", () => {
    for (const key of PRESET_KEYS) {
      const answer = answerPreset(key, context());
      expect(answer.length, key).toBeGreaterThan(40);
      expect(answer, key).toContain("Answered directly from your stored data, without an AI model.");
      expect(PRESET_QUESTIONS[key]).toMatch(/\?$/);
    }
  });

  it("recommends only stored listings, links them, and does not promise an offer", () => {
    const answer = answerPreset("apply_first", context());
    expect(answer).toContain(`[IT Support Intern at Acme](/internships/${match.listingId})`);
    expect(answer).toContain("It does not guarantee an offer.");
    expect(answer).toContain("You submit each application yourself");
  });

  it("explains a match score from its stored components and separates required from preferred gaps", () => {
    const answer = answerPreset("match_score", context());
    expect(answer).toContain("match score 74/100");
    expect(answer).toContain("Required skills: 20 of 40 points. 1 of 2 required skills found.");
    expect(answer).toContain("Required skills not found on your resume: Active Directory.");
    expect(answer).toContain("never disqualify you");
    expect(answer).toContain("It is not a prediction that you will be hired.");
  });

  it("lists missing skills with real listing counts", () => {
    const answer = answerPreset("missing_skills", context());
    expect(answer).toContain("**Active Directory**: requested by 7 listings.");
    expect(answer).not.toContain("**Windows**");
  });

  it("says evidence is unavailable instead of inventing any", () => {
    const answer = answerPreset("hiring_evidence", context());
    expect(answer).toContain("evidence is unavailable, not that companies are not hiring");
    expect(answer).not.toMatch(/recently hired/i);
  });

  it("quotes evidence with its source and a caveat when some exists", () => {
    const answer = answerPreset(
      "hiring_evidence",
      context({
        overview: {
          ...context().overview,
          companiesWithEvidence: [
            {
              company: "Acme",
              evidenceCount: 2,
              strongest: "A public page mentions Acme welcoming interns.",
              sourceUrl: "https://acme.example/news",
              confidence: "medium",
            },
          ],
        },
      }),
    );
    expect(answer).toContain(
      "**Acme**: 2 evidence records (medium confidence). A public page mentions Acme welcoming interns. [Source](https://acme.example/news)",
    );
    expect(answer).toContain("does not prove a hire came from any particular listing");
  });

  it("asks for a resume or a research run when the data needed is missing", () => {
    const noResume = context({ resume: null });
    for (const key of ["apply_first", "missing_skills", "match_score", "improve_resume"] as const)
      expect(answerPreset(key, noResume), key).toContain("[Resume Center](/resumes)");
    const empty = context({
      overview: {
        ...context().overview,
        totals: {
          newListings: 0,
          activeListings: 0,
          verifiedListings: 0,
          matchingListings: 0,
          expiredThisWeek: 0,
        },
        applyNext: [],
        topSkills: [],
        recommendedSkills: [],
      },
      matches: [],
    });
    expect(answerPreset("apply_first", empty)).toContain("[AI Research Agent](/research)");
    expect(answerPreset("study_week", empty)).toContain("[AI Research Agent](/research)");
  });

  it("gives resume advice for the internship in focus and never suggests adding untrue skills", () => {
    const focused = context({
      focus: {
        listingId: match.listingId,
        title: match.title,
        company: match.company,
        status: "active",
        location: null,
        deadline: null,
        postedAt: null,
        verificationScore: 82,
        verificationTier: match.verificationTier,
        verificationReason: null,
        verificationComponents: [],
        requiredSkills: [],
        preferredSkills: [],
        match,
      },
    });
    const answer = answerPreset("improve_resume", focused);
    expect(answer).toContain("If you genuinely have any of them");
    expect(answer).toContain("Add a project that shows Active Directory administration.");
    expect(answer).toContain("Only add skills and experience that are true.");
    expect(answer).toContain("Your uploaded file is never changed");
  });
});

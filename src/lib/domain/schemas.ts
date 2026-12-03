import { z } from "zod";

/**
 * Shapes stored in jsonb columns. They are validated on the way in (AI output, user edits)
 * and parsed defensively on the way out, so a malformed row can never crash a page.
 */

const stringList = z.array(z.string().trim().min(1).max(160)).max(80);

export const educationLevelSchema = z.enum(["high_school", "associate", "bachelor", "master", "doctorate"]);
export type EducationLevel = z.infer<typeof educationLevelSchema>;

export const listingRequirementsSchema = z.object({
  requiredSkills: stringList.default([]),
  preferredSkills: stringList.default([]),
  educationLevel: educationLevelSchema.nullable().default(null),
  educationFields: stringList.default([]),
  enrollmentRequired: z.boolean().nullable().default(null),
  minExperienceYears: z.number().min(0).max(20).nullable().default(null),
  requiredCertifications: stringList.default([]),
  preferredCertifications: stringList.default([]),
  coursework: stringList.default([]),
  citizenshipRequired: z.boolean().nullable().default(null),
  sponsorshipAvailable: z.boolean().nullable().default(null),
  clearanceRequired: z.boolean().nullable().default(null),
});
export type ListingRequirements = z.infer<typeof listingRequirementsSchema>;

export const EMPTY_REQUIREMENTS: ListingRequirements = listingRequirementsSchema.parse({});

export function parseRequirements(value: unknown): ListingRequirements {
  const parsed = listingRequirementsSchema.safeParse(value ?? {});
  return parsed.success ? parsed.data : EMPTY_REQUIREMENTS;
}

const shortText = z.string().trim().max(300);
const nullableText = shortText.nullable().default(null);

export const resumeProfileSchema = z.object({
  contact: z
    .object({
      name: nullableText,
      email: nullableText,
      phone: nullableText,
      location: nullableText,
      links: z.array(shortText).max(10).default([]),
    })
    .default({ name: null, email: null, phone: null, location: null, links: [] }),
  summary: z.string().trim().max(2000).nullable().default(null),
  technicalSkills: stringList.default([]),
  programmingLanguages: stringList.default([]),
  operatingSystems: stringList.default([]),
  tools: stringList.default([]),
  certifications: z
    .array(z.object({ name: shortText.min(1), issuer: nullableText, date: nullableText }))
    .max(30)
    .default([]),
  projects: z
    .array(
      z.object({
        name: shortText.min(1),
        description: z.string().trim().max(1500).nullable().default(null),
        technologies: stringList.default([]),
      }),
    )
    .max(30)
    .default([]),
  experience: z
    .array(
      z.object({
        title: shortText.min(1),
        organization: nullableText,
        startDate: nullableText,
        endDate: nullableText,
        highlights: z.array(z.string().trim().max(600)).max(20).default([]),
      }),
    )
    .max(30)
    .default([]),
  education: z
    .array(
      z.object({
        institution: shortText.min(1),
        degree: nullableText,
        field: nullableText,
        graduationDate: nullableText,
        gpa: nullableText,
      }),
    )
    .max(10)
    .default([]),
  coursework: stringList.default([]),
});
export type ResumeProfile = z.infer<typeof resumeProfileSchema>;

export const EMPTY_RESUME_PROFILE: ResumeProfile = resumeProfileSchema.parse({});

export function parseResumeProfile(value: unknown): ResumeProfile {
  const parsed = resumeProfileSchema.safeParse(value ?? {});
  return parsed.success ? parsed.data : EMPTY_RESUME_PROFILE;
}

// ---------- Verification ----------

export const suspiciousFlagSchema = z.object({
  code: z.string(),
  severity: z.enum(["high", "medium", "low"]),
  detail: z.string(),
});
export type SuspiciousFlag = z.infer<typeof suspiciousFlagSchema>;

export const scoreComponentSchema = z.object({
  key: z.string(),
  label: z.string(),
  points: z.number(),
  max: z.number(),
  explanation: z.string(),
});
export type ScoreComponent = z.infer<typeof scoreComponentSchema>;

export const verificationBreakdownSchema = z.object({
  components: z.array(scoreComponentSchema),
  penalties: z.array(z.object({ code: z.string(), points: z.number(), explanation: z.string() })),
  total: z.number(),
  tierReason: z.string(),
});
export type VerificationBreakdown = z.infer<typeof verificationBreakdownSchema>;

// ---------- Matching ----------

export const qualificationSchema = z.object({
  label: z.string(),
  detail: z.string(),
  level: z.enum(["required", "preferred"]),
});
export type Qualification = z.infer<typeof qualificationSchema>;

export const matchResultSchema = z.object({
  score: z.number(),
  verdict: z.enum(["strong", "good", "stretch", "poor"]),
  components: z.array(
    z.object({
      key: z.string(),
      label: z.string(),
      weight: z.number(),
      earned: z.number(),
      explanation: z.string(),
    }),
  ),
  matchedRequiredSkills: z.array(z.string()),
  missingRequiredSkills: z.array(z.string()),
  matchedPreferredSkills: z.array(z.string()),
  missingPreferredSkills: z.array(z.string()),
  qualificationsMet: z.array(qualificationSchema),
  qualificationsUnmet: z.array(qualificationSchema),
  recommendations: z.array(z.string()),
  explanation: z.string(),
});
export type MatchResult = z.infer<typeof matchResultSchema>;

export function parseMatchResult(value: unknown): MatchResult | null {
  const parsed = matchResultSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

// ---------- Resume analysis ----------

export const resumeAnalysisSchema = z.object({
  generatedAt: z.string(),
  method: z.enum(["llm", "heuristic"]),
  completeness: z.number().min(0).max(100),
  missing: z.array(
    z.object({ area: z.string(), detail: z.string(), severity: z.enum(["high", "medium", "low"]) }),
  ),
  strengths: z.array(z.string()),
  recommendations: z.array(z.string()),
  stats: z.object({
    wordCount: z.number(),
    skillCount: z.number(),
    quantifiedBullets: z.number(),
    totalBullets: z.number(),
  }),
});
export type ResumeAnalysis = z.infer<typeof resumeAnalysisSchema>;

export function parseResumeAnalysis(value: unknown): ResumeAnalysis | null {
  const parsed = resumeAnalysisSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

// ---------- Weekly report ----------

const reportListingSchema = z.object({
  id: z.string(),
  title: z.string(),
  company: z.string(),
  category: z.string(),
  verificationScore: z.number(),
  tier: z.string(),
  matchScore: z.number().nullable(),
  reason: z.string(),
});
export type ReportListing = z.infer<typeof reportListingSchema>;

export const weeklyReportSchema = z.object({
  weekStart: z.string(),
  generatedAt: z.string(),
  totals: z.object({
    newListings: z.number(),
    activeListings: z.number(),
    verifiedListings: z.number(),
    matchingListings: z.number(),
    expiredThisWeek: z.number(),
  }),
  newInternships: z.array(reportListingSchema),
  bestVerified: z.array(reportListingSchema),
  bestMatches: z.array(reportListingSchema),
  companiesWithEvidence: z.array(
    z.object({
      company: z.string(),
      evidenceCount: z.number(),
      strongest: z.string(),
      sourceUrl: z.string(),
      confidence: z.string(),
    }),
  ),
  topSkills: z.array(
    z.object({ name: z.string(), slug: z.string(), listingCount: z.number(), haveIt: z.boolean() }),
  ),
  recommendedSkills: z.array(z.object({ name: z.string(), slug: z.string(), reason: z.string() })),
  applyNext: z.array(reportListingSchema),
  notes: z.array(z.string()),
});
export type WeeklyReport = z.infer<typeof weeklyReportSchema>;

export function parseWeeklyReport(value: unknown): WeeklyReport | null {
  const parsed = weeklyReportSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

import type { InternshipCategory, WorkArrangement } from "@/lib/domain/enums";
import type { ListingRequirements, MatchResult, Qualification } from "@/lib/domain/schemas";
import { skillDisplayName, skillKey } from "@/lib/skills/match";
import { CATEGORY_BASELINE_SKILLS } from "@/server/research/requirements";
import { EDUCATION_ORDER, type CandidateProfile } from "./candidate";

export type MatchListing = {
  title: string;
  companyName: string;
  category: InternshipCategory;
  location: string | null;
  arrangement: WorkArrangement;
  requirements: ListingRequirements;
};

/** Relative importance of each criterion. Criteria a listing does not mention are left out and the rest rescaled. */
export const MATCH_WEIGHTS = {
  requiredSkills: 35,
  education: 15,
  preferredSkills: 10,
  experience: 10,
  certifications: 8,
  projects: 7,
  coursework: 5,
  eligibility: 5,
  location: 5,
} as const;

type ComponentKey = keyof typeof MATCH_WEIGHTS;
type Component = { key: ComponentKey; label: string; ratio: number; explanation: string };

const EDUCATION_LABELS = {
  high_school: "a high school diploma",
  associate: "an associate degree",
  bachelor: "a bachelor's degree",
  master: "a master's degree",
  doctorate: "a doctorate",
} as const;

function names(keys: string[], originals: Map<string, string>): string[] {
  return keys.map((key) => skillDisplayName(key, originals.get(key)));
}

function partition(
  requested: string[],
  have: Set<string>,
): { matched: string[]; missing: string[]; originals: Map<string, string> } {
  const originals = new Map<string, string>();
  const matched: string[] = [];
  const missing: string[] = [];
  for (const name of requested) {
    const key = skillKey(name);
    if (originals.has(key)) continue;
    originals.set(key, name);
    (have.has(key) ? matched : missing).push(key);
  }
  return { matched, missing, originals };
}

function fieldMatches(listingFields: string[], candidateFields: string[]): boolean {
  if (listingFields.some((field) => /related/i.test(field)) && candidateFields.length > 0) return true;
  return listingFields.some((field) => {
    const wanted = field.toLowerCase();
    return candidateFields.some((have) => have.includes(wanted) || wanted.includes(have));
  });
}

function locationMatches(listingLocation: string, places: string[]): boolean {
  const haystack = listingLocation.toLowerCase();
  return places.some((place) => {
    const tokens = place
      .toLowerCase()
      .split(/[,/]+/)
      .map((token) => token.trim())
      .filter((token) => token.length >= 2);
    return tokens.some((token) =>
      new RegExp(`(^|[^a-z])${token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z]|$)`).test(haystack),
    );
  });
}

/**
 * Deterministic, explainable resume-to-listing match.
 *
 * Required and preferred qualifications are scored separately: missing a preferred item costs
 * a little, missing a required one costs more, and neither automatically rejects a listing.
 */
export function computeMatch(
  listing: MatchListing,
  candidate: CandidateProfile,
  now: Date = new Date(),
): MatchResult {
  const req = listing.requirements;
  const components: Component[] = [];
  const met: Qualification[] = [];
  const unmet: Qualification[] = [];
  const recommendations: string[] = [];

  // ----- Skills -----
  const statedSkills = req.requiredSkills.length + req.preferredSkills.length > 0;
  const required = partition(req.requiredSkills, candidate.skillKeys);
  const preferred = partition(
    statedSkills ? req.preferredSkills : CATEGORY_BASELINE_SKILLS[listing.category],
    candidate.skillKeys,
  );
  const requiredTotal = required.matched.length + required.missing.length;
  const preferredTotal = preferred.matched.length + preferred.missing.length;

  if (requiredTotal > 0) {
    components.push({
      key: "requiredSkills",
      label: "Required skills",
      ratio: required.matched.length / requiredTotal,
      explanation: `You have ${required.matched.length} of ${requiredTotal} required skills.`,
    });
  }
  if (preferredTotal > 0) {
    components.push({
      key: "preferredSkills",
      label: statedSkills ? "Preferred skills" : "Typical skills for this kind of role",
      ratio: preferred.matched.length / preferredTotal,
      explanation: statedSkills
        ? `You have ${preferred.matched.length} of ${preferredTotal} preferred skills. These are nice-to-have, not required.`
        : `The listing names no specific skills, so it was compared with ${preferredTotal} skills typical for this category; you have ${preferred.matched.length}.`,
    });
  }

  // ----- Education -----
  if (req.educationLevel || req.educationFields.length > 0) {
    let levelRatio = 1;
    if (req.educationLevel) {
      const label = EDUCATION_LABELS[req.educationLevel];
      if (!candidate.educationLevel) {
        levelRatio = 0.5;
        unmet.push({
          label: `Pursuing or holding ${label}`,
          detail: "Your education level is not on your profile or resume yet.",
          level: "required",
        });
        recommendations.push("Add your degree level to Settings so education requirements can be checked.");
      } else {
        const gap =
          EDUCATION_ORDER.indexOf(req.educationLevel) - EDUCATION_ORDER.indexOf(candidate.educationLevel);
        levelRatio = gap <= 0 ? 1 : gap === 1 ? 0.5 : 0;
        (gap <= 0 ? met : unmet).push({
          label: `Pursuing or holding ${label}`,
          detail:
            gap <= 0
              ? "Your education meets this."
              : `Your profile shows ${EDUCATION_LABELS[candidate.educationLevel]}.`,
          level: "required",
        });
      }
    }
    let fieldRatio = 1;
    if (req.educationFields.length > 0) {
      const matches = fieldMatches(req.educationFields, candidate.educationFields);
      fieldRatio = matches ? 1 : candidate.educationFields.length === 0 ? 0.5 : 0.3;
      (matches ? met : unmet).push({
        label: `Field of study: ${req.educationFields.join(", ")}`,
        detail: matches
          ? "Your field of study fits."
          : candidate.educationFields.length === 0
            ? "Your major is not on your profile or resume yet."
            : "Your listed field of study is different.",
        level: "required",
      });
    }
    const ratio =
      req.educationLevel && req.educationFields.length > 0
        ? levelRatio * 0.6 + fieldRatio * 0.4
        : levelRatio * fieldRatio;
    components.push({
      key: "education",
      label: "Education",
      ratio,
      explanation:
        ratio >= 0.99
          ? "You meet the stated education requirements."
          : "You partly meet the stated education requirements.",
    });
  }

  // ----- Experience -----
  if (req.minExperienceYears && req.minExperienceYears > 0) {
    const ratio = Math.min(1, candidate.experienceYears / req.minExperienceYears);
    const qualification: Qualification = {
      label: `${req.minExperienceYears}+ year${req.minExperienceYears === 1 ? "" : "s"} of experience`,
      detail: `Your resume shows about ${candidate.experienceYears} year${candidate.experienceYears === 1 ? "" : "s"}.`,
      level: "required",
    };
    (ratio >= 1 ? met : unmet).push(qualification);
    components.push({ key: "experience", label: "Experience", ratio, explanation: qualification.detail });
  }

  // ----- Certifications -----
  const requiredCerts = partition(req.requiredCertifications, candidate.skillKeys);
  const preferredCerts = partition(req.preferredCertifications, candidate.skillKeys);
  const certDenominator =
    requiredCerts.matched.length +
    requiredCerts.missing.length +
    (preferredCerts.matched.length + preferredCerts.missing.length) * 0.5;
  if (certDenominator > 0) {
    const ratio = (requiredCerts.matched.length + preferredCerts.matched.length * 0.5) / certDenominator;
    for (const key of requiredCerts.matched)
      met.push({
        label: skillDisplayName(key, requiredCerts.originals.get(key)),
        detail: "Certification on your resume.",
        level: "required",
      });
    for (const key of requiredCerts.missing)
      unmet.push({
        label: skillDisplayName(key, requiredCerts.originals.get(key)),
        detail: "Required certification not found on your resume.",
        level: "required",
      });
    for (const key of preferredCerts.matched)
      met.push({
        label: skillDisplayName(key, preferredCerts.originals.get(key)),
        detail: "Preferred certification on your resume.",
        level: "preferred",
      });
    for (const key of preferredCerts.missing)
      unmet.push({
        label: skillDisplayName(key, preferredCerts.originals.get(key)),
        detail: "Preferred certification, not required.",
        level: "preferred",
      });
    components.push({
      key: "certifications",
      label: "Certifications",
      ratio,
      explanation:
        ratio >= 0.99
          ? "You hold the certifications mentioned."
          : "Some mentioned certifications are not on your resume.",
    });
  }

  // ----- Coursework -----
  if (req.coursework.length > 0) {
    const covered = req.coursework.filter((course) => {
      const key = skillKey(course);
      return candidate.skillKeys.has(key) || candidate.courseworkText.includes(course.toLowerCase());
    });
    const ratio = covered.length / req.coursework.length;
    components.push({
      key: "coursework",
      label: "Relevant coursework",
      ratio,
      explanation: `Your resume covers ${covered.length} of ${req.coursework.length} coursework areas mentioned.`,
    });
    if (ratio < 1)
      recommendations.push("List relevant coursework on your resume; this listing asks about it.");
  }

  // ----- Projects -----
  const allRequestedKeys = [
    ...required.matched,
    ...required.missing,
    ...(statedSkills ? [...preferred.matched, ...preferred.missing] : []),
  ];
  if (allRequestedKeys.length > 0) {
    const demonstrated = allRequestedKeys.filter((key) => candidate.projectSkillKeys.has(key));
    const target = Math.min(3, allRequestedKeys.length);
    const ratio = Math.min(1, demonstrated.length / target);
    components.push({
      key: "projects",
      label: "Projects",
      ratio,
      explanation:
        candidate.projectCount === 0
          ? "No projects are listed on your resume."
          : `Your projects demonstrate ${demonstrated.length} of the skills this listing asks for.`,
    });
    if (ratio < 1) {
      const gap = [...required.missing, ...required.matched]
        .filter((key) => !candidate.projectSkillKeys.has(key))
        .slice(0, 2);
      if (gap.length > 0) {
        recommendations.push(
          `Add or build a project that shows ${names(gap, required.originals).join(" and ")}.`,
        );
      }
    }
  }

  // ----- Eligibility -----
  const eligibilityChecks: number[] = [];
  if (req.citizenshipRequired === true) {
    const status = candidate.workAuthorization;
    const ratio = status === "us_citizen" ? 1 : status === null ? 0.5 : 0;
    eligibilityChecks.push(ratio);
    (ratio === 1 ? met : unmet).push({
      label: "U.S. citizenship required",
      detail:
        status === null
          ? "Your work authorization is not set in Settings."
          : ratio === 1
            ? "You meet this."
            : "Your profile shows a different status.",
      level: "required",
    });
  }
  if (req.sponsorshipAvailable === false) {
    const status = candidate.workAuthorization;
    const ratio = status === "visa_requires_sponsorship" ? 0 : status === null ? 0.5 : 1;
    eligibilityChecks.push(ratio);
    (ratio === 1 ? met : unmet).push({
      label: "No visa sponsorship offered",
      detail:
        status === null
          ? "Your work authorization is not set in Settings."
          : ratio === 1
            ? "You do not need sponsorship."
            : "Your profile says you need sponsorship.",
      level: "required",
    });
  }
  if (req.enrollmentRequired === true) {
    const enrolled = candidate.graduationDate ? candidate.graduationDate.getTime() > now.getTime() : null;
    const ratio = enrolled === true ? 1 : enrolled === null ? 0.5 : 0;
    eligibilityChecks.push(ratio);
    (ratio === 1 ? met : unmet).push({
      label: "Currently enrolled student",
      detail:
        enrolled === null
          ? "Your graduation date is not set."
          : enrolled
            ? "Your graduation date is in the future."
            : "Your graduation date has passed.",
      level: "required",
    });
  }
  if (req.clearanceRequired === true) {
    unmet.push({
      label: "Security clearance or public trust",
      detail: "Clearance eligibility cannot be checked from a resume; read the posting carefully.",
      level: "required",
    });
  }
  if (eligibilityChecks.length > 0) {
    const ratio = Math.min(...eligibilityChecks);
    components.push({
      key: "eligibility",
      label: "Internship eligibility",
      ratio,
      explanation:
        ratio === 1
          ? "You meet the stated eligibility rules."
          : "At least one eligibility rule is unmet or unknown.",
    });
  }

  // ----- Location & arrangement -----
  if (listing.arrangement !== "unknown" || listing.location) {
    let ratio: number;
    let explanation: string;
    const acceptsArrangement =
      listing.arrangement === "unknown" || candidate.preferredArrangements.includes(listing.arrangement);
    if (!acceptsArrangement) {
      ratio = 0.2;
      explanation = `This role is ${listing.arrangement}, which is not among your preferred work arrangements.`;
    } else if (listing.arrangement === "remote") {
      ratio = 1;
      explanation = "Remote role, which you accept.";
    } else if (!listing.location) {
      ratio = 0.7;
      explanation = "The listing does not state a location.";
    } else {
      const places = [...candidate.preferredLocations, ...(candidate.location ? [candidate.location] : [])];
      if (places.length === 0) {
        ratio = 0.7;
        explanation = "Add preferred locations in Settings to check location fit.";
      } else if (locationMatches(listing.location, places)) {
        ratio = 1;
        explanation = `Located in ${listing.location}, which matches your locations.`;
      } else {
        ratio = 0.3;
        explanation = `Located in ${listing.location}, outside your preferred locations.`;
      }
    }
    components.push({ key: "location", label: "Location & work arrangement", ratio, explanation });
  }

  // ----- Total -----
  const totalWeight = components.reduce((sum, component) => sum + MATCH_WEIGHTS[component.key], 0);
  const score =
    totalWeight === 0
      ? 0
      : Math.round(
          (components.reduce((sum, component) => sum + component.ratio * MATCH_WEIGHTS[component.key], 0) /
            totalWeight) *
            100,
        );

  const verdict: MatchResult["verdict"] =
    score >= 75 ? "strong" : score >= 55 ? "good" : score >= 35 ? "stretch" : "poor";

  const missingRequiredNames = names(required.missing, required.originals);
  const missingPreferredNames = statedSkills ? names(preferred.missing, preferred.originals) : [];
  for (const name of missingRequiredNames.slice(0, 4)) {
    recommendations.unshift(`Learn or document ${name}: it is a required skill for this role.`);
  }
  if (required.missing.length === 0 && missingPreferredNames.length > 0) {
    recommendations.push(
      `Strengthen your application with ${missingPreferredNames.slice(0, 3).join(", ")} (preferred, not required).`,
    );
  }

  const explanationParts: string[] = [];
  if (requiredTotal > 0) {
    explanationParts.push(
      required.missing.length === 0
        ? `You have all ${requiredTotal} required skills`
        : `You have ${required.matched.length} of ${requiredTotal} required skills (missing ${missingRequiredNames.slice(0, 3).join(", ")}${required.missing.length > 3 ? "…" : ""})`,
    );
  } else {
    explanationParts.push(
      "The listing does not state required skills, so the score relies on typical skills for this category and the other criteria",
    );
  }
  const blocking = unmet.filter((item) => item.level === "required");
  if (blocking.length > 0) {
    explanationParts.push(
      `${blocking.length} stated requirement${blocking.length === 1 ? " is" : "s are"} unmet or unknown (${blocking
        .slice(0, 2)
        .map((item) => item.label)
        .join("; ")})`,
    );
  }
  const verdictText = {
    strong: "This is a strong match for the stated requirements.",
    good: "This is a good match; a tailored resume should make you competitive.",
    stretch:
      "This is a stretch: you meet part of what is asked, and the gaps are a clear guide to what to learn.",
    poor: "This is a weak match right now.",
  }[verdict];

  return {
    score,
    verdict,
    components: components.map((component) => ({
      key: component.key,
      label: component.label,
      weight: Math.round((MATCH_WEIGHTS[component.key] / totalWeight) * 100),
      earned: Math.round(((component.ratio * MATCH_WEIGHTS[component.key]) / totalWeight) * 100),
      explanation: component.explanation,
    })),
    matchedRequiredSkills: names(required.matched, required.originals),
    missingRequiredSkills: missingRequiredNames,
    matchedPreferredSkills: statedSkills ? names(preferred.matched, preferred.originals) : [],
    missingPreferredSkills: missingPreferredNames,
    qualificationsMet: met,
    qualificationsUnmet: unmet,
    recommendations: [...new Set(recommendations)].slice(0, 6),
    explanation: `${explanationParts.join(". ")}. ${verdictText}`,
  };
}

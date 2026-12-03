import type { AssistantContext, AssistantMatch } from "./context";

export const PRESET_QUESTIONS = {
  apply_first: "Which internships should I apply for first?",
  missing_skills: "Which skills am I missing?",
  match_score: "Why did I receive this match score?",
  hiring_evidence: "Which companies have the strongest hiring evidence?",
  study_week: "What should I study this week?",
  improve_resume: "How can I improve my resume for this job?",
} as const;
export type PresetKey = keyof typeof PRESET_QUESTIONS;
export const PRESET_KEYS = Object.keys(PRESET_QUESTIONS) as [PresetKey, ...PresetKey[]];

const FOOTER = "\n\n_Answered directly from your stored data, without an AI model._";
const link = (match: { listingId: string; title: string; company: string }) =>
  `[${match.title} at ${match.company}](/internships/${match.listingId})`;
const NO_RESUME =
  "You have not uploaded a resume yet, so there are no match scores to work from. Upload one in the [Resume Center](/resumes) and I can answer this from your real data.";
const NO_LISTINGS =
  "No active internships are stored yet. Run the [AI Research Agent](/research) to discover and verify listings first.";

function explainMatch(match: AssistantMatch): string {
  const lines = [
    `**${link(match)}**: match score ${match.matchScore}/100.`,
    match.explanation,
    "",
    "How the score was calculated:",
  ];
  for (const component of match.components)
    lines.push(
      `- ${component.label}: ${Math.round(component.earned)} of ${component.weight} points. ${component.explanation}`,
    );
  if (match.missingRequiredSkills.length > 0)
    lines.push("", `Required skills not found on your resume: ${match.missingRequiredSkills.join(", ")}.`);
  if (match.missingPreferredSkills.length > 0)
    lines.push(
      `Preferred skills not found (these lower the score only slightly and never disqualify you): ${match.missingPreferredSkills.join(", ")}.`,
    );
  lines.push(
    "",
    "A match score compares your resume with the posting. It is not a prediction that you will be hired.",
  );
  return lines.join("\n");
}

/**
 * Deterministic answers to the built-in questions, used when no AI model is configured. Every
 * sentence is assembled from stored rows, so nothing here can be invented.
 */
export function answerPreset(key: PresetKey, context: AssistantContext): string {
  const { overview, matches, resume, focus } = context;
  switch (key) {
    case "apply_first": {
      if (!resume) return NO_RESUME + FOOTER;
      if (overview.totals.activeListings === 0) return NO_LISTINGS + FOOTER;
      if (overview.applyNext.length === 0) {
        const fallback = matches.filter((match) => !match.applied).slice(0, 3);
        if (fallback.length === 0)
          return (
            `None of the ${overview.totals.activeListings} active listings currently has a stored match for you. Open [Find Internships](/internships) to review them.` +
            FOOTER
          );
        return (
          [
            `No listing is currently both verified and within reach of your strong-match threshold (${context.profile.strongMatchThreshold}). Your closest matches are:`,
            ...fallback.map(
              (match) =>
                `- ${link(match)}: match ${match.matchScore}/100, ${match.verificationTier.toLowerCase()} (verification ${match.verificationScore}/100).`,
            ),
            "",
            "Check the verification details before applying to any listing that is not verified.",
          ].join("\n") + FOOTER
        );
      }
      return (
        [
          "These are verified as open and match your resume best, so they are the strongest to apply to first:",
          ...overview.applyNext.map(
            (listing) =>
              `- [${listing.title} at ${listing.company}](/internships/${listing.id}): ${listing.reason}`,
          ),
          "",
          "Verification shows a posting is real and open. It does not guarantee an offer. You submit each application yourself on the employer's site.",
        ].join("\n") + FOOTER
      );
    }
    case "missing_skills": {
      if (!resume) return NO_RESUME + FOOTER;
      const missing = overview.topSkills.filter((skill) => !skill.haveIt);
      if (overview.topSkills.length === 0) return NO_LISTINGS + FOOTER;
      if (missing.length === 0)
        return (
          `Your resume already covers all of the ${overview.topSkills.length} most-requested skills in active listings.` +
          FOOTER
        );
      return (
        [
          `Of the ${overview.topSkills.length} skills requested most often across ${overview.totals.activeListings} active listings, these are not on your resume or marked completed:`,
          ...missing.map(
            (skill) =>
              `- **${skill.name}**: requested by ${skill.listingCount} ${skill.listingCount === 1 ? "listing" : "listings"}.`,
          ),
          "",
          "See [My Career Roadmap](/roadmap) for learning resources and to track your progress.",
        ].join("\n") + FOOTER
      );
    }
    case "match_score": {
      if (!resume) return NO_RESUME + FOOTER;
      const target = focus?.match ?? matches[0];
      if (!target)
        return (
          (focus
            ? `There is no stored match score for ${focus.title} at ${focus.company} yet.`
            : "There are no stored match scores yet. Run the [AI Research Agent](/research) to discover listings.") +
          FOOTER
        );
      const intro = focus?.match
        ? ""
        : "You did not pick a specific internship, so this explains your highest match.\n\n";
      return intro + explainMatch(target) + FOOTER;
    }
    case "hiring_evidence": {
      if (overview.companiesWithEvidence.length === 0) {
        return (
          "No medium- or high-confidence hiring evidence has been collected in the last 60 days. That means evidence is unavailable, not that companies are not hiring. An open posting on a company's official career site still counts as recruiting activity and is shown on each listing." +
          FOOTER
        );
      }
      return (
        [
          "Companies with the most medium- or high-confidence evidence collected in the last 60 days:",
          ...overview.companiesWithEvidence.map(
            (company) =>
              `- **${company.company}**: ${company.evidenceCount} evidence ${company.evidenceCount === 1 ? "record" : "records"} (${company.confidence} confidence). ${company.strongest} [Source](${company.sourceUrl})`,
          ),
          "",
          "Evidence shows recruiting activity at the company. It does not prove a hire came from any particular listing.",
        ].join("\n") + FOOTER
      );
    }
    case "study_week": {
      if (overview.recommendedSkills.length === 0)
        return (
          (overview.totals.activeListings === 0
            ? NO_LISTINGS
            : "There is nothing to recommend right now: your resume and completed skills already cover what active listings request.") +
          FOOTER
        );
      const lines = [
        "Based on what active listings ask for and what you do not have yet, focus on:",
        ...overview.recommendedSkills.slice(0, 3).map((skill) => `- **${skill.name}**: ${skill.reason}`),
      ];
      if (context.skillsInProgress.length > 0)
        lines.push(
          "",
          `You are already working on: ${context.skillsInProgress.map((skill) => `${skill.name} (${skill.level})`).join(", ")}.`,
        );
      if (context.goals.length > 0)
        lines.push(
          `Active goals: ${context.goals.map((goal) => `${goal.title} (${goal.progress}%)`).join("; ")}.`,
        );
      lines.push("", "Learning resources for each skill are in [My Career Roadmap](/roadmap).");
      return lines.join("\n") + FOOTER;
    }
    case "improve_resume": {
      if (!resume) return NO_RESUME + FOOTER;
      const lines: string[] = [];
      const target = focus?.match ?? null;
      if (focus && target) {
        lines.push(`For **${link(target)}** (match ${target.matchScore}/100):`);
        if (target.missingRequiredSkills.length > 0)
          lines.push(
            `- The posting requires skills not found on your resume: ${target.missingRequiredSkills.join(", ")}. If you genuinely have any of them, add them with a project or experience that shows it. If not, they are the ones to learn first.`,
          );
        if (target.missingPreferredSkills.length > 0)
          lines.push(`- Preferred skills not found: ${target.missingPreferredSkills.join(", ")}.`);
        for (const recommendation of target.recommendations) lines.push(`- ${recommendation}`);
        lines.push("");
      } else if (focus) {
        lines.push(
          `There is no stored match for ${focus.title} at ${focus.company}, so these are general improvements.`,
          "",
        );
      }
      lines.push(
        `General findings for your primary resume "${resume.label}"${resume.completeness === null ? "" : ` (completeness ${resume.completeness}/100)`}:`,
      );
      const findings = [...resume.missing, ...resume.recommendations];
      if (findings.length === 0) lines.push("- No gaps were found in the stored analysis.");
      for (const finding of findings.slice(0, 8)) lines.push(`- ${finding}`);
      lines.push(
        "",
        "Only add skills and experience that are true. Your uploaded file is never changed; upload a new version in the [Resume Center](/resumes) when you have edited it.",
      );
      return lines.join("\n") + FOOTER;
    }
  }
}

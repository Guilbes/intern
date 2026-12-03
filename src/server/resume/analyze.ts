import type { ResumeAnalysis, ResumeProfile } from "@/lib/domain/schemas";

type Missing = ResumeAnalysis["missing"][number];

const QUANTIFIED =
  /(\d+%|\$\s?\d|\b\d{2,}\b|\b\d+\s?(users|tickets|devices|students|customers|employees|servers|machines|hours|people|clients|endpoints)\b)/i;

/**
 * Rule-based resume review: what is missing, what is strong, and what to fix first.
 * Every finding is derived from the extracted profile, so it can be traced to a concrete gap.
 */
export function analyzeResume(
  profile: ResumeProfile,
  rawText: string,
  now: Date = new Date(),
): ResumeAnalysis {
  const missing: Missing[] = [];
  const strengths: string[] = [];
  const recommendations: string[] = [];

  const skillCount =
    profile.technicalSkills.length +
    profile.programmingLanguages.length +
    profile.operatingSystems.length +
    profile.tools.length;
  const bullets = profile.experience.flatMap((entry) => entry.highlights);
  const quantifiedBullets = bullets.filter((bullet) => QUANTIFIED.test(bullet)).length;
  const wordCount = rawText.split(/\s+/).filter(Boolean).length;

  if (!profile.contact.email)
    missing.push({ area: "Contact", detail: "No email address was found.", severity: "high" });
  if (!profile.contact.phone)
    missing.push({ area: "Contact", detail: "No phone number was found.", severity: "low" });
  if (!profile.contact.links.some((link) => /linkedin/i.test(link))) {
    missing.push({ area: "Contact", detail: "No LinkedIn profile link was found.", severity: "low" });
  }
  if (profile.education.length === 0) {
    missing.push({ area: "Education", detail: "No education section was found.", severity: "high" });
  } else if (!profile.education.some((entry) => entry.graduationDate)) {
    missing.push({
      area: "Education",
      detail: "No expected graduation date is listed; most internships ask for it.",
      severity: "medium",
    });
  }
  if (skillCount < 5) {
    missing.push({
      area: "Skills",
      detail: `Only ${skillCount} technical skills were found.`,
      severity: "high",
    });
  }
  if (profile.operatingSystems.length === 0) {
    missing.push({
      area: "Skills",
      detail: "No operating systems are listed (for example Windows, Linux, macOS).",
      severity: "medium",
    });
  }
  if (profile.projects.length === 0) {
    missing.push({
      area: "Projects",
      detail: "No projects are listed. Projects are the main way to show skills before a first internship.",
      severity: "high",
    });
  }
  if (profile.experience.length === 0) {
    missing.push({
      area: "Experience",
      detail: "No work experience is listed. Part-time, campus and volunteer roles count.",
      severity: "medium",
    });
  }
  if (profile.certifications.length === 0) {
    missing.push({ area: "Certifications", detail: "No certifications are listed.", severity: "low" });
  }
  if (profile.coursework.length === 0) {
    missing.push({ area: "Coursework", detail: "No relevant coursework is listed.", severity: "low" });
  }
  if (bullets.length > 0 && quantifiedBullets / bullets.length < 0.25) {
    missing.push({
      area: "Impact",
      detail: `Only ${quantifiedBullets} of ${bullets.length} experience bullet points include a number or measurable result.`,
      severity: "medium",
    });
  }
  if (wordCount > 0 && wordCount < 150) {
    missing.push({
      area: "Length",
      detail: `The resume is very short (${wordCount} words).`,
      severity: "medium",
    });
  } else if (wordCount > 900) {
    missing.push({
      area: "Length",
      detail: `The resume is long (${wordCount} words). One page is the norm for internships.`,
      severity: "low",
    });
  }

  if (skillCount >= 10) strengths.push(`Lists ${skillCount} technical skills across several areas.`);
  if (profile.projects.length >= 2) strengths.push(`Includes ${profile.projects.length} projects.`);
  if (profile.certifications.length > 0)
    strengths.push(
      `Holds ${profile.certifications
        .map((cert) => cert.name)
        .slice(0, 3)
        .join(", ")}.`,
    );
  if (profile.experience.length > 0)
    strengths.push(
      `Shows ${profile.experience.length} experience ${profile.experience.length === 1 ? "entry" : "entries"}.`,
    );
  if (bullets.length > 0 && quantifiedBullets / bullets.length >= 0.4)
    strengths.push("Many bullet points include measurable results.");

  const severityOrder = { high: 0, medium: 1, low: 2 } as const;
  missing.sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity]);

  const advice: Record<string, string> = {
    Contact: "Put your email, phone and LinkedIn URL at the top of the page.",
    Education: "Add your school, degree, major and expected graduation month and year.",
    Skills: "Add a skills section grouped by type: operating systems, tools, networking, programming.",
    Projects:
      "Add two or three projects with the tools used and what you built, for example a home lab or a ticketing workflow.",
    Experience:
      "Add any job, campus role or volunteering, and describe the technical or customer-facing parts.",
    Certifications:
      "If you are working toward a certification such as CompTIA A+, list it as in progress with a target date.",
    Coursework: "Add a 'Relevant coursework' line with four to six courses that match the roles you want.",
    Impact: "Rewrite bullet points to include numbers: tickets resolved, devices supported, time saved.",
    Length: "Aim for one full page.",
  };
  for (const item of missing) {
    const tip = advice[item.area];
    if (tip && !recommendations.includes(tip)) recommendations.push(tip);
  }

  const weights = { high: 14, medium: 7, low: 3 } as const;
  const completeness = Math.max(0, 100 - missing.reduce((sum, item) => sum + weights[item.severity], 0));

  return {
    generatedAt: now.toISOString(),
    method: "heuristic",
    completeness,
    missing,
    strengths,
    recommendations: recommendations.slice(0, 8),
    stats: { wordCount, skillCount, quantifiedBullets, totalBullets: bullets.length },
  };
}

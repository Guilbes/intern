import { Constants, type Database } from "@/lib/supabase/database.types";

export type Enums = Database["public"]["Enums"];
export type Tables = Database["public"]["Tables"];
export type Row<T extends keyof Tables> = Tables[T]["Row"];
export type Insert<T extends keyof Tables> = Tables[T]["Insert"];
export type Update<T extends keyof Tables> = Tables[T]["Update"];

export type InternshipCategory = Enums["internship_category"];
export type VerificationTier = Enums["verification_tier"];
export type ListingStatus = Enums["listing_status"];
export type SourceType = Enums["source_type"];
export type AtsProvider = Enums["ats_provider"];
export type WorkArrangement = Enums["work_arrangement"];
export type LinkStatus = Enums["link_status"];
export type OpenStatus = Enums["open_status"];
export type EvidenceType = Enums["evidence_type"];
export type ConfidenceLevel = Enums["confidence_level"];
export type SkillCategory = Enums["skill_category"];
export type SkillDifficulty = Enums["skill_difficulty"];
export type SkillStatus = Enums["skill_status"];
export type GoalStatus = Enums["goal_status"];
export type CertificationStatus = Enums["certification_status"];
export type ApplicationStatus = Enums["application_status"];
export type NotificationType = Enums["notification_type"];
export type RunStatus = Enums["run_status"];

const E = Constants.public.Enums;
export const INTERNSHIP_CATEGORIES = E.internship_category;
export const VERIFICATION_TIERS = E.verification_tier;
export const WORK_ARRANGEMENTS = E.work_arrangement;
export const SKILL_CATEGORIES = E.skill_category;
export const SKILL_STATUSES = E.skill_status;
export const GOAL_STATUSES = E.goal_status;
export const CERTIFICATION_STATUSES = E.certification_status;
export const APPLICATION_STATUSES = E.application_status;
export const NOTIFICATION_TYPES = E.notification_type;
export const EVIDENCE_TYPES = E.evidence_type;

export const CATEGORY_LABELS: Record<InternshipCategory, string> = {
  help_desk: "Help Desk",
  it_support: "IT Support",
  technical_support: "Technical Support",
  cybersecurity: "Cybersecurity",
  information_technology: "Information Technology",
  computer_science: "Computer Science",
  it_risk_management: "IT Risk Management",
  grc: "Governance, Risk & Compliance",
  security_analyst: "Security Analyst",
  systems_administration: "Systems Administration",
  network_administration: "Network Administration",
};

export type Tone = "good" | "info" | "warning" | "critical" | "neutral";

export const TIER_META: Record<VerificationTier, { label: string; tone: Tone; description: string }> = {
  verified_recent_hire: {
    label: "Verified recent hire",
    tone: "good",
    description:
      "The posting is live on the company's own careers system and there is verified public evidence that the company recently brought on interns or entry-level staff. This is about the company, not a promise about this posting.",
  },
  verified_active_posting: {
    label: "Verified active job posting",
    tone: "good",
    description:
      "The posting was confirmed live on the company's own careers system and the application link works. That shows the role is advertised, not that someone will be hired.",
  },
  recruiting_activity: {
    label: "Evidence of recent recruiting activity",
    tone: "info",
    description:
      "There is public evidence that the company is recruiting, but this posting could not be confirmed on the company's own site.",
  },
  unconfirmed: {
    label: "Unconfirmed hiring activity",
    tone: "neutral",
    description:
      "Nothing could be confirmed either way. Treat it as a lead and check the company's site yourself.",
  },
  stale_or_suspicious: {
    label: "Potentially stale or suspicious listing",
    tone: "critical",
    description:
      "The posting looks closed, very old, repeatedly reposted, unreachable or shows warning signs. It is kept out of recommendations.",
  },
};

export const APPLICATION_STATUS_LABELS: Record<ApplicationStatus, string> = {
  interested: "Interested",
  saved: "Saved",
  planning_to_apply: "Planning to apply",
  applied: "Applied",
  assessment: "Assessment",
  interview: "Interview",
  rejected: "Rejected",
  accepted: "Accepted",
};

/** Statuses that count as an application having been submitted. */
export const SUBMITTED_STATUSES: readonly ApplicationStatus[] = [
  "applied",
  "assessment",
  "interview",
  "rejected",
  "accepted",
];

export const SKILL_CATEGORY_LABELS: Record<SkillCategory, string> = {
  help_desk_it_support: "Help Desk & IT Support",
  networking: "Networking",
  cybersecurity: "Cybersecurity",
  operating_systems: "Operating Systems",
  programming: "Programming",
  cloud_computing: "Cloud Computing",
  risk_grc: "Risk Management & GRC",
  professional: "Professional Skills",
};

export const EVIDENCE_TYPE_LABELS: Record<EvidenceType, string> = {
  intern_welcome_announcement: "Announcement welcoming interns or new hires",
  university_recruiting: "University recruiting announcement",
  employee_profile_update: "Public employee profile update",
  internship_program_page: "Internship program page",
  hiring_update: "Company hiring update",
  archived_posting_history: "Archived posting history",
  active_official_postings: "Open roles on the official careers board",
};

export const ARRANGEMENT_LABELS: Record<WorkArrangement, string> = {
  remote: "Remote",
  hybrid: "Hybrid",
  onsite: "On-site",
  unknown: "Not stated",
};

export const LINK_STATUS_LABELS: Record<LinkStatus, string> = {
  working: "Working",
  broken: "Broken",
  redirected_generic: "Redirects to a generic page",
  blocked: "Could not be checked (site blocks automated requests)",
  unchecked: "Not checked yet",
};

export const NOTIFICATION_TYPE_LABELS: Record<NotificationType, string> = {
  new_internships: "Newly discovered internships",
  strong_match: "Strong resume matches",
  deadline: "Application deadlines",
  verification_change: "Verification status changes",
  listing_expired: "Expired listings",
  goal_completed: "Completed learning goals",
  weekly_report: "Weekly research reports",
  research_finished: "Research runs finishing",
};

/** Self-assessed skill level, stored as 0–4. */
export const PROFICIENCY_LABELS = [
  "Not started",
  "Beginner",
  "Developing",
  "Proficient",
  "Advanced",
] as const;

export const SKILL_STATUS_LABELS: Record<SkillStatus, string> = {
  not_started: "Not started",
  learning: "Learning",
  completed: "Completed",
};

export const OPEN_STATUS_LABELS: Record<OpenStatus, string> = {
  open: "Accepting applications",
  closed: "No longer accepting applications",
  unknown: "Could not be confirmed",
};

export const CONFIDENCE_META: Record<ConfidenceLevel, { label: string; tone: Tone }> = {
  high: { label: "High confidence", tone: "good" },
  medium: { label: "Medium confidence", tone: "info" },
  low: { label: "Low confidence", tone: "neutral" },
};

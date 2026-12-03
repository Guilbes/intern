import type { ApplicationStatus, Tone } from "@/lib/domain/enums";

export const STATUS_TONES: Record<ApplicationStatus, Tone> = {
  interested: "neutral",
  saved: "neutral",
  planning_to_apply: "info",
  applied: "info",
  assessment: "warning",
  interview: "warning",
  rejected: "critical",
  accepted: "good",
};

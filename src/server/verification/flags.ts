import type { SourceType } from "@/lib/domain/enums";
import type { SuspiciousFlag } from "@/lib/domain/schemas";
import { daysBetween } from "@/lib/dates";

export type FlagInput = {
  title: string;
  description: string;
  applyUrl: string;
  companyDomain: string | null;
  sourceType: SourceType;
  /** False when only a search snippet is available, so length-based checks would be unfair. */
  hasFullDescription: boolean;
  postedAt: Date | null;
  repostCount: number;
  now: Date;
};

const FREE_MAIL =
  /[a-z0-9._%+-]+@(gmail|yahoo|outlook|hotmail|aol|proton|protonmail|icloud|mail)\.[a-z.]{2,}/i;
const PAYMENT =
  /\b((application|training|registration|processing|onboarding|background check|equipment|starter kit) fee|pay (a|an|the|your) (fee|deposit)|refundable deposit|wire transfer|money order|cashier'?s check|gift cards?|purchase (your own )?equipment (and|then) (be|get) reimbursed)\b/i;
const CHAT_CONTACT =
  /\b(telegram|whatsapp|signal app|text (us|me|hr) at|contact (us|me|hr) on (telegram|whatsapp))\b/i;
const SENSITIVE =
  /\b(provide|send|submit|share|include)\b.{0,60}\b(social security number|ssn|bank account|routing number|credit card|debit card|passport (number|copy))\b/i;
const UNREALISTIC_PAY =
  /(\$\s?[2-9]\d{2,}\s?(\/|per|an)\s?h(ou)?r\b|earn (up to )?\$\s?\d{1,2},?\d{3}\s?(\+)?\s?(per|a|every|each)\s?(week|day)\b|\$\s?\d{4,}\s?(per|a)\s?day\b)/i;
const COMMISSION_ONLY =
  /\b(commission[- ]only|100% commission|commission[- ]based (pay|compensation) only|multi[- ]level marketing|recruit (others|friends) to)\b/i;
const GENERIC_FORM_HOSTS = [
  "docs.google.com",
  "forms.gle",
  "bit.ly",
  "tinyurl.com",
  "t.co",
  "linktr.ee",
  "typeform.com",
  "jotform.com",
];

function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

/**
 * Looks for characteristics commonly seen in fake, stale or "ghost" postings.
 * Every flag is a reason to look closer, not proof of fraud, and is shown to the user verbatim.
 */
export function detectSuspiciousFlags(input: FlagInput): SuspiciousFlag[] {
  const flags: SuspiciousFlag[] = [];
  const text = `${input.title}\n${input.description}`;

  if (PAYMENT.test(text)) {
    flags.push({
      code: "payment_requested",
      severity: "high",
      detail:
        "The posting mentions a fee, deposit or money transfer. Legitimate employers do not charge applicants.",
    });
  }
  if (SENSITIVE.test(text)) {
    flags.push({
      code: "sensitive_information_requested",
      severity: "high",
      detail: "The posting asks for bank, card or government ID details up front.",
    });
  }
  if (CHAT_CONTACT.test(text)) {
    flags.push({
      code: "chat_app_contact",
      severity: "high",
      detail: "Applicants are directed to a personal messaging app instead of an application system.",
    });
  }
  if (FREE_MAIL.test(input.description)) {
    flags.push({
      code: "personal_email_contact",
      severity: "medium",
      detail: "The contact address uses a free personal email provider rather than a company domain.",
    });
  }
  if (UNREALISTIC_PAY.test(text)) {
    flags.push({
      code: "unrealistic_pay",
      severity: "medium",
      detail: "The stated pay is far above what internships normally offer.",
    });
  }
  if (COMMISSION_ONLY.test(text)) {
    flags.push({
      code: "commission_only",
      severity: "medium",
      detail: "Compensation appears to be commission-only or recruitment-based.",
    });
  }

  const applyHost = hostOf(input.applyUrl);
  if (!applyHost) {
    flags.push({
      code: "invalid_apply_link",
      severity: "high",
      detail: "The application link is not a valid web address.",
    });
  } else if (GENERIC_FORM_HOSTS.some((host) => applyHost === host || applyHost.endsWith(`.${host}`))) {
    flags.push({
      code: "generic_form_application",
      severity: "medium",
      detail: `Applications are collected through ${applyHost}, not a company careers system.`,
    });
  }

  if (input.hasFullDescription && input.description.trim().length < 300) {
    flags.push({
      code: "vague_description",
      severity: "low",
      detail: "The description is unusually short and gives few details about the role.",
    });
  }

  if (input.postedAt) {
    const age = daysBetween(input.postedAt, input.now);
    if (age > 180) {
      flags.push({
        code: "very_old_posting",
        severity: "high",
        detail: `The posting is ${age} days old. Internship postings rarely stay open this long.`,
      });
    } else if (age > 90) {
      flags.push({
        code: "old_posting",
        severity: "medium",
        detail: `The posting is ${age} days old and may no longer be actively reviewed.`,
      });
    }
  }

  if (input.repostCount >= 3) {
    flags.push({
      code: "reposted_repeatedly",
      severity: "high",
      detail: `The same role has been reposted ${input.repostCount} times, a common sign of a posting that is not being filled.`,
    });
  } else if (input.repostCount === 2) {
    flags.push({
      code: "reposted_repeatedly",
      severity: "medium",
      detail: "The same role has been reposted twice.",
    });
  }

  return flags;
}

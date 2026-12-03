import type { ConfidenceLevel, EvidenceType } from "@/lib/domain/enums";
import { daysBetween } from "@/lib/dates";

export type EvidenceFacts = {
  type: EvidenceType;
  /** The source is hosted on the company's own domain or its official careers system. */
  isOfficialSource: boolean;
  publishedAt: Date | null;
  /** The text explicitly says people were hired / joined / started (not merely that roles exist). */
  explicitHireStatement: boolean;
  mentionsInternsOrEntryLevel: boolean;
  method: "llm" | "heuristic" | "system";
  now: Date;
};

/**
 * Confidence is computed from stated facts by fixed rules so it can be explained and
 * cannot be talked up by a model. In particular:
 *  - a personal profile update can never be "high" (it does not prove how or why someone was hired);
 *  - keyword-only (heuristic) classification can never be "high";
 *  - undated or old material can never be "high".
 */
export function assessEvidenceConfidence(facts: EvidenceFacts): ConfidenceLevel {
  const ageDays = facts.publishedAt ? daysBetween(facts.publishedAt, facts.now) : null;
  const recent = ageDays !== null && ageDays <= 365;
  const fairlyRecent = ageDays !== null && ageDays <= 548;

  if (facts.type === "active_official_postings") {
    return facts.isOfficialSource ? "medium" : "low";
  }
  if (facts.type === "employee_profile_update") {
    return recent && facts.explicitHireStatement && facts.mentionsInternsOrEntryLevel ? "medium" : "low";
  }
  if (facts.type === "archived_posting_history") {
    return "medium";
  }
  if (
    facts.method !== "heuristic" &&
    facts.isOfficialSource &&
    recent &&
    facts.explicitHireStatement &&
    facts.mentionsInternsOrEntryLevel
  ) {
    return "high";
  }
  if (
    (facts.isOfficialSource && (fairlyRecent || ageDays === null)) ||
    (facts.explicitHireStatement && fairlyRecent)
  ) {
    return facts.method === "heuristic" && !facts.isOfficialSource ? "low" : "medium";
  }
  return "low";
}

export type EvidenceRecord = {
  evidence_type: EvidenceType;
  confidence: ConfidenceLevel;
  published_at: string | null;
  collected_at: string;
  link_ok: boolean | null;
};

export type EvidenceSummary = {
  /** High-confidence, recent, explicit announcements that interns / entry-level staff joined. */
  verifiedHire: number;
  /** Medium-or-better signs that the company is actively recruiting. */
  recruiting: number;
  /** Low-confidence items: shown to the user, never counted toward the score. */
  unconfirmed: number;
  total: number;
};

const HIRE_TYPES: readonly EvidenceType[] = ["intern_welcome_announcement", "hiring_update"];

export function summarizeEvidence(records: readonly EvidenceRecord[], now: Date): EvidenceSummary {
  const summary: EvidenceSummary = { verifiedHire: 0, recruiting: 0, unconfirmed: 0, total: 0 };
  for (const record of records) {
    if (record.link_ok === false) continue; // a dead source cannot be shown as proof
    summary.total += 1;
    const reference = new Date(record.published_at ?? record.collected_at);
    const ageDays = daysBetween(reference, now);
    if (
      record.confidence === "high" &&
      HIRE_TYPES.includes(record.evidence_type) &&
      record.published_at &&
      ageDays <= 365
    ) {
      summary.verifiedHire += 1;
    } else if (record.confidence !== "low" && ageDays <= 548) {
      summary.recruiting += 1;
    } else {
      summary.unconfirmed += 1;
    }
  }
  return summary;
}

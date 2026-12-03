import type { SourceType, WorkArrangement } from "@/lib/domain/enums";

/** A posting as read from a source, before classification and storage. */
export type RawPosting = {
  sourceName: string;
  sourceType: SourceType;
  externalId: string;
  title: string;
  companyName: string;
  location: string | null;
  descriptionText: string;
  /** False when only a search snippet is available. */
  hasFullDescription: boolean;
  url: string;
  applyUrl: string;
  postedAt: string | null;
  postedAtSource: "ats_api" | "page" | "search" | "archive" | "unknown";
  deadline: string | null;
  compensation: string | null;
  /** Source-provided hint that this is an internship (e.g. Lever "commitment: Intern"). */
  internshipHint: boolean;
  arrangementHint: WorkArrangement | null;
};

export type FeedResult =
  | { status: "ok"; postings: RawPosting[]; boardUrl: string }
  | { status: "not_found"; error: string }
  | { status: "error"; error: string };

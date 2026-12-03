import "server-only";
import { randomUUID } from "node:crypto";
import { parseResumeProfile, resumeProfileSchema, type ResumeProfile } from "@/lib/domain/schemas";
import { normalizeSkillName, resolveSkill } from "@/lib/skills/match";
import { toJson } from "@/lib/supabase/json";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import { errorMessage, uniqueBy } from "@/lib/utils";
import { UserError } from "@/server/action";
import { isAiConfigured } from "@/server/ai/client";
import { extractResumeWithAi } from "@/server/ai/extractors";
import { recomputeMatchesForUser } from "@/server/matching/service";
import { upsertProgressSnapshot } from "@/server/roadmap/service";
import { analyzeResume } from "./analyze";
import { extractResumeHeuristically } from "./extract-heuristic";
import {
  DOCX_MIME,
  MAX_RESUME_BYTES,
  PDF_MIME,
  detectResumeType,
  extractResumeText,
  sha256Hex,
  type ResumeMime,
} from "./parse";

export const RESUME_BUCKET = "resumes";
const MIN_TEXT_LENGTH = 80;
const MAX_VERSIONS = 25;

export class ResumeError extends UserError {}

const SKILL_KINDS = [
  ["technicalSkills", "technical"],
  ["programmingLanguages", "programming_language"],
  ["operatingSystems", "operating_system"],
  ["tools", "tool"],
] as const;

function profileSkillRows(profile: ResumeProfile): Array<{ name: string; kind: string }> {
  const rows: Array<{ name: string; kind: string }> = [];
  for (const [field, kind] of SKILL_KINDS) for (const name of profile[field]) rows.push({ name, kind });
  for (const certification of profile.certifications)
    rows.push({ name: certification.name, kind: "certification" });
  return uniqueBy(rows, (row) => `${row.kind}:${normalizeSkillName(row.name)}`).filter(
    (row) => normalizeSkillName(row.name).length > 0,
  );
}

/** Rebuild the per-skill rows for a version from its (possibly corrected) profile. */
async function syncResumeSkills(
  client: AppSupabaseClient,
  userId: string,
  versionId: string,
  profile: ResumeProfile,
  extracted: ResumeProfile,
): Promise<void> {
  const extractedKeys = new Set(
    profileSkillRows(extracted).map((row) => `${row.kind}:${normalizeSkillName(row.name)}`),
  );
  const rows = profileSkillRows(profile);
  const slugs = [
    ...new Set(rows.map((row) => resolveSkill(row.name)).filter((slug): slug is string => slug !== null)),
  ];
  const idBySlug = new Map<string, string>();
  if (slugs.length > 0) {
    const { data, error } = await client.from("skills").select("id, slug").in("slug", slugs);
    if (error) throw new Error(`Could not load skills: ${error.message}`);
    for (const skill of data) idBySlug.set(skill.slug, skill.id);
  }
  const { error: deleteError } = await client
    .from("resume_skills")
    .delete()
    .eq("resume_version_id", versionId)
    .eq("user_id", userId);
  if (deleteError) throw new Error(`Could not update resume skills: ${deleteError.message}`);
  if (rows.length === 0) return;
  const { error } = await client.from("resume_skills").insert(
    rows.map((row) => {
      const slug = resolveSkill(row.name);
      const normalized = normalizeSkillName(row.name);
      return {
        resume_version_id: versionId,
        user_id: userId,
        skill_id: slug ? (idBySlug.get(slug) ?? null) : null,
        name: row.name.slice(0, 120),
        normalized_name: normalized,
        kind: row.kind,
        source: extractedKeys.has(`${row.kind}:${normalized}`) ? "extracted" : "manual",
      };
    }),
  );
  if (error) throw new Error(`Could not store resume skills: ${error.message}`);
}

/** After anything that changes what the primary resume says: refresh matches and this week's snapshot. */
export async function refreshDerivedData(client: AppSupabaseClient, userId: string): Promise<void> {
  await recomputeMatchesForUser(client, userId);
  await upsertProgressSnapshot(client, userId);
}

async function parseAndStore(
  client: AppSupabaseClient,
  userId: string,
  versionId: string,
  bytes: Uint8Array,
  mime: ResumeMime,
): Promise<"parsed" | "failed"> {
  const markFailed = async (message: string) => {
    await client
      .from("resume_versions")
      .update({ parse_status: "failed", parse_error: message.slice(0, 500) })
      .eq("id", versionId)
      .eq("user_id", userId);
    return "failed" as const;
  };

  let rawText: string;
  try {
    rawText = await extractResumeText(bytes, mime);
  } catch (error) {
    console.error("resume text extraction failed:", errorMessage(error));
    return markFailed("The file could not be read. It may be corrupted or password-protected.");
  }
  if (rawText.length < MIN_TEXT_LENGTH) {
    return markFailed(
      "No text could be read from this file. Scanned or image-only resumes are not supported; export a text-based PDF or DOCX instead.",
    );
  }

  let extracted: ResumeProfile;
  let method: "llm" | "heuristic" = "heuristic";
  if (isAiConfigured()) {
    try {
      extracted = await extractResumeWithAi(rawText);
      method = "llm";
    } catch (error) {
      console.error("AI resume extraction failed, using keyword extraction:", errorMessage(error));
      extracted = extractResumeHeuristically(rawText);
    }
  } else {
    extracted = extractResumeHeuristically(rawText);
  }

  const analysis = { ...analyzeResume(extracted, rawText), method };
  const { error } = await client
    .from("resume_versions")
    .update({
      parse_status: "parsed",
      parse_error: null,
      raw_text: rawText.slice(0, 200_000),
      extraction_method: method,
      ai_extraction: toJson(extracted),
      profile: toJson(extracted),
      analysis: toJson(analysis),
    })
    .eq("id", versionId)
    .eq("user_id", userId);
  if (error) throw new Error(`Could not save the extracted resume: ${error.message}`);
  await syncResumeSkills(client, userId, versionId, extracted, extracted);
  return "parsed";
}

export type UploadResult = { versionId: string; status: "parsed" | "failed"; isPrimary: boolean };

/**
 * Store an uploaded resume as a new version and extract its contents.
 * The file is written once to private storage under the user's folder and never modified afterwards.
 */
export async function uploadResume(
  client: AppSupabaseClient,
  userId: string,
  file: { name: string; bytes: Uint8Array },
  label?: string,
): Promise<UploadResult> {
  if (file.bytes.length === 0) throw new ResumeError("The file is empty.");
  if (file.bytes.length > MAX_RESUME_BYTES) throw new ResumeError("The file is larger than 5 MB.", 413);
  const mime = detectResumeType(file.bytes);
  if (!mime) throw new ResumeError("Only PDF and DOCX files are supported.", 415);

  const sha256 = sha256Hex(file.bytes);
  const { data: existing, error: existingError } = await client
    .from("resume_versions")
    .select("id, label, sha256, is_primary, resume_id")
    .eq("user_id", userId);
  if (existingError) throw new Error(`Could not check existing resumes: ${existingError.message}`);
  const duplicate = existing.find((version) => version.sha256 === sha256);
  if (duplicate) throw new ResumeError(`This exact file is already uploaded as "${duplicate.label}".`, 409);
  if (existing.length >= MAX_VERSIONS)
    throw new ResumeError(
      `You can keep up to ${MAX_VERSIONS} versions. Delete one you no longer need first.`,
      409,
    );

  let resumeId = existing[0]?.resume_id;
  if (!resumeId) {
    const { data: resume, error } = await client
      .from("resumes")
      .insert({ user_id: userId })
      .select("id")
      .single();
    if (error) throw new Error(`Could not create resume: ${error.message}`);
    resumeId = resume.id;
  }

  const versionId = randomUUID();
  const storagePath = `${userId}/${versionId}.${mime === PDF_MIME ? "pdf" : "docx"}`;
  const { error: uploadError } = await client.storage
    .from(RESUME_BUCKET)
    .upload(storagePath, file.bytes, { contentType: mime, upsert: false });
  if (uploadError) throw new Error(`Could not store the file: ${uploadError.message}`);

  const isPrimary = !existing.some((version) => version.is_primary);
  const filename = file.name.replace(/[\u0000-\u001f\\/]/g, "_").slice(0, 200) || "resume";
  const { error: insertError } = await client.from("resume_versions").insert({
    id: versionId,
    resume_id: resumeId,
    user_id: userId,
    label: (label?.trim() || filename.replace(/\.(pdf|docx)$/i, "")).slice(0, 120) || "Resume",
    storage_path: storagePath,
    original_filename: filename,
    mime_type: mime,
    file_size: file.bytes.length,
    sha256,
    is_primary: isPrimary,
  });
  if (insertError) {
    await client.storage.from(RESUME_BUCKET).remove([storagePath]);
    throw new Error(`Could not save the resume: ${insertError.message}`);
  }

  const status = await parseAndStore(client, userId, versionId, file.bytes, mime);
  if (isPrimary && status === "parsed") await refreshDerivedData(client, userId);
  return { versionId, status, isPrimary };
}

async function getOwnedVersion(client: AppSupabaseClient, userId: string, versionId: string) {
  const { data, error } = await client
    .from("resume_versions")
    .select("*")
    .eq("id", versionId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error(`Could not load the resume: ${error.message}`);
  if (!data) throw new ResumeError("Resume version not found.", 404);
  return data;
}

/** Read the stored file again and redo text extraction (used when parsing failed or the extractor improved). */
export async function reparseVersion(
  client: AppSupabaseClient,
  userId: string,
  versionId: string,
): Promise<"parsed" | "failed"> {
  const version = await getOwnedVersion(client, userId, versionId);
  const { data: blob, error } = await client.storage.from(RESUME_BUCKET).download(version.storage_path);
  if (error || !blob) throw new Error(`Could not read the stored file: ${error?.message ?? "missing"}`);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const mime = version.mime_type === DOCX_MIME ? DOCX_MIME : PDF_MIME;
  const status = await parseAndStore(client, userId, versionId, bytes, mime);
  if (version.is_primary) await refreshDerivedData(client, userId);
  return status;
}

/** Save the user's corrections to the extracted data. The uploaded file and the original extraction stay untouched. */
export async function saveProfileCorrections(
  client: AppSupabaseClient,
  userId: string,
  versionId: string,
  input: unknown,
): Promise<void> {
  const version = await getOwnedVersion(client, userId, versionId);
  if (version.parse_status !== "parsed")
    throw new ResumeError("This version has not been parsed, so there is nothing to correct yet.", 409);
  const parsed = resumeProfileSchema.safeParse(input);
  if (!parsed.success)
    throw new ResumeError(parsed.error.issues[0]?.message ?? "The corrected data is not valid.");
  const profile = parsed.data;
  const analysis = {
    ...analyzeResume(profile, version.raw_text ?? ""),
    method: version.extraction_method ?? "heuristic",
  };
  const { error } = await client
    .from("resume_versions")
    .update({ profile: toJson(profile), analysis: toJson(analysis) })
    .eq("id", versionId)
    .eq("user_id", userId);
  if (error) throw new Error(`Could not save corrections: ${error.message}`);
  await syncResumeSkills(client, userId, versionId, profile, parseResumeProfile(version.ai_extraction));
  if (version.is_primary) await refreshDerivedData(client, userId);
}

/** Discard corrections and go back to what the extractor originally produced. */
export async function resetProfileCorrections(
  client: AppSupabaseClient,
  userId: string,
  versionId: string,
): Promise<void> {
  const version = await getOwnedVersion(client, userId, versionId);
  if (version.parse_status !== "parsed") throw new ResumeError("This version has not been parsed.", 409);
  await saveProfileCorrections(client, userId, versionId, parseResumeProfile(version.ai_extraction));
}

export async function renameVersion(
  client: AppSupabaseClient,
  userId: string,
  versionId: string,
  label: string,
): Promise<void> {
  const { data, error } = await client
    .from("resume_versions")
    .update({ label })
    .eq("id", versionId)
    .eq("user_id", userId)
    .select("id");
  if (error) throw new Error(`Could not rename the resume: ${error.message}`);
  if (data.length === 0) throw new ResumeError("Resume version not found.", 404);
}

export async function setPrimaryVersion(
  client: AppSupabaseClient,
  userId: string,
  versionId: string,
): Promise<void> {
  const version = await getOwnedVersion(client, userId, versionId);
  if (version.parse_status !== "parsed")
    throw new ResumeError("Only a successfully parsed version can be the primary resume.", 409);
  const { error } = await client.rpc("set_primary_resume_version", { p_version_id: versionId });
  if (error) throw new Error(`Could not set the primary resume: ${error.message}`);
  await refreshDerivedData(client, userId);
}

/** Delete a version and its file. If it was primary, the most recent parsed version takes over. */
export async function deleteVersion(
  client: AppSupabaseClient,
  userId: string,
  versionId: string,
): Promise<void> {
  const version = await getOwnedVersion(client, userId, versionId);
  const { error: storageError } = await client.storage.from(RESUME_BUCKET).remove([version.storage_path]);
  if (storageError) throw new Error(`Could not delete the stored file: ${storageError.message}`);
  const { error } = await client.from("resume_versions").delete().eq("id", versionId).eq("user_id", userId);
  if (error) throw new Error(`Could not delete the resume: ${error.message}`);
  if (!version.is_primary) return;
  const { data: next } = await client
    .from("resume_versions")
    .select("id")
    .eq("user_id", userId)
    .eq("parse_status", "parsed")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (next) {
    const { error: primaryError } = await client.rpc("set_primary_resume_version", { p_version_id: next.id });
    if (primaryError) throw new Error(`Could not set the primary resume: ${primaryError.message}`);
  }
  await refreshDerivedData(client, userId);
}

/** Short-lived link to the original file. RLS on storage ensures only the owner can create one. */
export async function getDownloadUrl(
  client: AppSupabaseClient,
  userId: string,
  versionId: string,
): Promise<string> {
  const version = await getOwnedVersion(client, userId, versionId);
  const { data, error } = await client.storage
    .from(RESUME_BUCKET)
    .createSignedUrl(version.storage_path, 60, { download: version.original_filename });
  if (error || !data)
    throw new Error(`Could not create a download link: ${error?.message ?? "unknown error"}`);
  return data.signedUrl;
}

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { EMPTY_RESUME_PROFILE } from "@/lib/domain/schemas";
import { analyzeResume } from "@/server/resume/analyze";
import { diffResumes } from "@/server/resume/diff";
import { extractResumeHeuristically } from "@/server/resume/extract-heuristic";
import { DOCX_MIME, PDF_MIME, detectResumeType, extractResumeText, sha256Hex } from "@/server/resume/parse";

const pdf = new Uint8Array(readFileSync("tests/fixtures/resume-sample.pdf"));
const docx = new Uint8Array(readFileSync("tests/fixtures/resume-sample.docx"));

describe("resume file handling", () => {
  it("identifies files by content, not by name", () => {
    expect(detectResumeType(pdf)).toBe(PDF_MIME);
    expect(detectResumeType(docx)).toBe(DOCX_MIME);
    expect(detectResumeType(new Uint8Array(readFileSync("tests/fixtures/not-a-resume.pdf")))).toBeNull();
    expect(detectResumeType(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]))).toBeNull(); // a zip that is not a DOCX
    expect(detectResumeType(new Uint8Array())).toBeNull();
  });

  it("hashes content deterministically", () => {
    expect(sha256Hex(pdf)).toBe(sha256Hex(new Uint8Array(pdf)));
    expect(sha256Hex(pdf)).not.toBe(sha256Hex(docx));
    expect(sha256Hex(pdf)).toMatch(/^[0-9a-f]{64}$/);
  });

  it("extracts text from PDF and DOCX", async () => {
    const pdfText = await extractResumeText(pdf, PDF_MIME);
    const docxText = await extractResumeText(docx, DOCX_MIME);
    for (const text of [pdfText, docxText]) {
      expect(text).toContain("Jordan Rivera");
      expect(text).toContain("IT Help Desk Assistant");
      expect(text).toContain("Wireshark");
    }
  });
});

describe("heuristic resume extraction", () => {
  it("finds contact details, education, skills, experience, projects and certifications", async () => {
    const profile = extractResumeHeuristically(await extractResumeText(pdf, PDF_MIME));
    expect(profile.contact.email).toBe("jordan.rivera@example.edu");
    expect(profile.contact.links.some((link) => link.includes("linkedin.com"))).toBe(true);
    expect(profile.education[0]?.graduationDate).toBe("May 2027");
    expect(profile.education[0]?.gpa).toBe("3.6");
    expect(profile.programmingLanguages).toEqual(
      expect.arrayContaining(["Python", "PowerShell", "SQL & relational databases"]),
    );
    expect(profile.tools).toEqual(
      expect.arrayContaining(["Packet analysis (Wireshark)", "Git & version control"]),
    );
    expect(profile.certifications.map((c) => c.name)).toContain("CompTIA A+");
    expect(profile.experience.map((e) => e.title)).toEqual([
      "IT Help Desk Assistant",
      "Computer Lab Monitor",
    ]);
    expect(profile.experience[0]?.highlights).toHaveLength(3);
    expect(profile.coursework).toContain("Computer Networks");
  });

  it("treats description and technology lines as part of the project above them", async () => {
    const profile = extractResumeHeuristically(await extractResumeText(pdf, PDF_MIME));
    expect(profile.projects.map((p) => p.name)).toEqual(["Home Lab Network", "Log Parser"]);
    expect(profile.projects[0]?.description).toContain("segmented home network");
    expect(profile.projects[0]?.technologies).toEqual(["pfSense", "Windows Server", "Active Directory"]);
    expect(profile.projects[1]?.technologies).toEqual(["Python", "Linux"]);
  });

  it("keeps listed skills the taxonomy does not know under their own names", () => {
    const profile = extractResumeHeuristically(
      "Sam Lee\nSKILLS\nTools: Obsidian, Wireshark\nLanguages: Rust, Python\n",
    );
    expect(profile.tools).toEqual(["Packet analysis (Wireshark)", "Obsidian"]);
    expect(profile.programmingLanguages).toEqual(["Python", "Rust"]);
  });

  it("returns an empty profile rather than inventing content", () => {
    expect(extractResumeHeuristically("")).toEqual(EMPTY_RESUME_PROFILE);
    const sparse = extractResumeHeuristically("Hello world. Nothing useful here.");
    expect(sparse.education).toEqual([]);
    expect(sparse.experience).toEqual([]);
    expect(sparse.certifications).toEqual([]);
  });
});

describe("resume analysis", () => {
  it("reports missing sections for a sparse resume and scores it low", () => {
    const analysis = analyzeResume(EMPTY_RESUME_PROFILE, "", new Date("2026-12-01T00:00:00Z"));
    expect(analysis.completeness).toBeLessThan(30);
    expect(analysis.missing.map((item) => item.area)).toEqual(
      expect.arrayContaining(["Contact", "Education"]),
    );
    expect(analysis.missing.some((item) => item.severity === "high")).toBe(true);
    expect(analysis.recommendations.length).toBeGreaterThan(0);
  });

  it("scores a complete resume high and counts measurable bullets", async () => {
    const text = await extractResumeText(pdf, PDF_MIME);
    const analysis = analyzeResume(extractResumeHeuristically(text), text, new Date("2026-12-01T00:00:00Z"));
    expect(analysis.completeness).toBeGreaterThanOrEqual(85);
    expect(analysis.stats.totalBullets).toBe(4);
    expect(analysis.stats.quantifiedBullets).toBe(3);
  });
});

describe("resume comparison", () => {
  it("lists what was added and removed between versions", async () => {
    const older = extractResumeHeuristically(await extractResumeText(pdf, PDF_MIME));
    const newer = {
      ...older,
      tools: [...older.tools.filter((tool) => tool !== "Git & version control"), "Splunk"],
      certifications: [...older.certifications, { name: "CompTIA Network+", issuer: null, date: null }],
    };
    const diff = diffResumes(
      { profile: older, rawText: "one two" },
      { profile: newer, rawText: "one two three" },
    );
    // Skills are compared by taxonomy entry, so Splunk shows up under its skill name.
    expect(diff.skills.added).toEqual(["SIEM & log analysis"]);
    expect(diff.skills.removed).toEqual(["Git & version control"]);
    expect(diff.certifications.added).toEqual(["CompTIA Network+"]);
    expect(diff.projects.added).toEqual([]);
    expect(diff.wordCount).toEqual({ before: 2, after: 3 });
  });
});

import "server-only";
import { createHash } from "node:crypto";

export const PDF_MIME = "application/pdf";
export const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
export const MAX_RESUME_BYTES = 5 * 1024 * 1024;

export type ResumeMime = typeof PDF_MIME | typeof DOCX_MIME;

/**
 * Identify the file type from its content, not its name or the browser-supplied MIME type,
 * so a renamed file cannot slip through.
 */
export function detectResumeType(bytes: Uint8Array): ResumeMime | null {
  if (bytes.length >= 5 && Buffer.from(bytes.subarray(0, 5)).toString("latin1") === "%PDF-") return PDF_MIME;
  // DOCX is a ZIP archive that contains word/document.xml.
  if (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04) {
    return Buffer.from(bytes).includes(Buffer.from("word/")) ? DOCX_MIME : null;
  }
  return null;
}

export function sha256Hex(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function tidy(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/\u0000/g, "")
    .replace(/[ \t ]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Extract plain text from a PDF or DOCX resume. The uploaded file itself is never altered. */
export async function extractResumeText(bytes: Uint8Array, mime: ResumeMime): Promise<string> {
  if (mime === PDF_MIME) {
    const { extractText } = await import("unpdf");
    // unpdf transfers the buffer to a worker, so hand it a copy.
    const { text } = await extractText(new Uint8Array(bytes), { mergePages: true });
    return tidy(Array.isArray(text) ? text.join("\n") : text);
  }
  const mammoth = await import("mammoth");
  const { value } = await mammoth.extractRawText({ buffer: Buffer.from(bytes) });
  return tidy(value);
}

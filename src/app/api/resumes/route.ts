import { NextResponse } from "next/server";
import { getSession } from "@/server/auth";
import { isWithinRateLimit } from "@/server/rate-limit";
import { MAX_RESUME_BYTES } from "@/server/resume/parse";
import { ResumeError, uploadResume } from "@/server/resume/service";

export const maxDuration = 60;

/** Upload a resume (multipart form: `file`, optional `label`). */
export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Sign in to upload a resume." }, { status: 401 });
  if (!(await isWithinRateLimit(`resume-upload:${session.user.id}`, 10, 3600))) {
    return NextResponse.json({ error: "Upload limit reached. Try again in an hour." }, { status: 429 });
  }
  // Reject oversized bodies before buffering them (multipart overhead allowed for).
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > MAX_RESUME_BYTES + 64 * 1024)
    return NextResponse.json({ error: "The file is larger than 5 MB." }, { status: 413 });

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "The upload could not be read." }, { status: 400 });
  }
  const file = form.get("file");
  const label = form.get("label");
  if (!(file instanceof File))
    return NextResponse.json({ error: "Choose a PDF or DOCX file to upload." }, { status: 400 });
  if (file.size > MAX_RESUME_BYTES)
    return NextResponse.json({ error: "The file is larger than 5 MB." }, { status: 413 });

  try {
    const result = await uploadResume(
      session.supabase,
      session.user.id,
      { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) },
      typeof label === "string" ? label : undefined,
    );
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    if (error instanceof ResumeError)
      return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("resume upload failed:", error);
    return NextResponse.json({ error: "The resume could not be saved. Please try again." }, { status: 500 });
  }
}

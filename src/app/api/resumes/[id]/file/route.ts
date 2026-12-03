import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/server/auth";
import { getDownloadUrl, ResumeError } from "@/server/resume/service";

/** Redirect the owner to a 60-second signed link for the original uploaded file. */
export async function GET(_request: Request, context: RouteContext<"/api/resumes/[id]/file">) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const id = z.uuid().safeParse((await context.params).id);
  if (!id.success) return NextResponse.json({ error: "Not found." }, { status: 404 });
  try {
    return NextResponse.redirect(await getDownloadUrl(session.supabase, session.user.id, id.data), 303);
  } catch (error) {
    if (error instanceof ResumeError)
      return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("resume download failed:", error);
    return NextResponse.json({ error: "The file could not be retrieved." }, { status: 500 });
  }
}

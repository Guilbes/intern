"use client";

import { LoaderCircle, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";

const MAX_BYTES = 5 * 1024 * 1024;

export function ResumeUpload() {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) {
      setError("Choose a PDF or DOCX file.");
      return;
    }
    if (file.size > MAX_BYTES) {
      setError("The file is larger than 5 MB.");
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const response = await fetch("/api/resumes", { method: "POST", body: form });
      const body = (await response.json().catch(() => null)) as {
        error?: string;
        status?: string;
        versionId?: string;
      } | null;
      if (!response.ok) {
        setError(body?.error ?? "The upload failed. Please try again.");
        return;
      }
      formRef.current?.reset();
      if (body?.status === "failed")
        toast.warning("The file was saved, but its text could not be read. Open the version for details.");
      else toast.success("Resume uploaded and analyzed.");
      router.refresh();
      if (body?.versionId && body.status === "parsed") router.push(`/resumes/${body.versionId}`);
    } catch {
      setError("The upload did not go through. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form ref={formRef} onSubmit={onSubmit} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-start">
      <Field
        label="Resume file"
        htmlFor="resume-file"
        hint="PDF or DOCX, up to 5 MB. The original file is stored privately and never changed."
        error={error ?? undefined}
      >
        <Input
          id="resume-file"
          name="file"
          type="file"
          required
          accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          className="file:bg-muted h-auto py-1.5 file:mr-3 file:rounded file:border-0 file:px-2 file:py-1 file:text-xs file:font-medium"
          aria-invalid={error ? true : undefined}
        />
      </Field>
      <Field
        label="Version name (optional)"
        htmlFor="resume-label"
        hint="For example: Fall 2026, security focus."
      >
        <Input id="resume-label" name="label" maxLength={120} placeholder="Defaults to the file name" />
      </Field>
      <Button type="submit" variant="primary" disabled={busy} aria-busy={busy} className="sm:mt-[26px]">
        {busy ? <LoaderCircle className="animate-spin" aria-hidden /> : <Upload aria-hidden />}
        {busy ? "Analyzing…" : "Upload"}
      </Button>
    </form>
  );
}

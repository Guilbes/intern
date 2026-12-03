"use client";

import { useState } from "react";
import {
  createApplication,
  updateApplication,
  type ApplicationInput,
} from "@/app/(app)/applications/actions";
import { useAction } from "@/components/shared/use-action";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { APPLICATION_STATUSES, APPLICATION_STATUS_LABELS, type ApplicationStatus } from "@/lib/domain/enums";

export type ResumeOption = { id: string; label: string; isPrimary: boolean };
export type ApplicationFormValues = {
  companyName: string;
  title: string;
  status: ApplicationStatus;
  appliedAt: string | null;
  deadline: string | null;
  applicationUrl: string | null;
  resumeVersionId: string | null;
  contactName: string | null;
  contactEmail: string | null;
  notes: string | null;
};

const EMPTY: ApplicationFormValues = {
  companyName: "",
  title: "",
  status: "interested",
  appliedAt: null,
  deadline: null,
  applicationUrl: null,
  resumeVersionId: null,
  contactName: null,
  contactEmail: null,
  notes: null,
};

/** Create or edit a tracked application. With `applicationId` it saves changes; without it, it creates one. */
export function ApplicationForm({
  applicationId,
  initial,
  resumes,
  onDone,
  footer,
}: {
  applicationId?: string;
  initial?: ApplicationFormValues;
  resumes: ResumeOption[];
  onDone?: (id: string) => void;
  footer?: React.ReactNode;
}) {
  const start = initial ?? {
    ...EMPTY,
    resumeVersionId: resumes.find((resume) => resume.isPrimary)?.id ?? null,
  };
  const [values, setValues] = useState<ApplicationFormValues>(start);
  const { pending, run } = useAction();
  const set = <K extends keyof ApplicationFormValues>(key: K, value: ApplicationFormValues[K]) =>
    setValues((current) => ({ ...current, [key]: value }));
  const prefix = applicationId ?? "new";

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const input: ApplicationInput = {
          ...values,
          applicationUrl: values.applicationUrl ?? "",
          contactEmail: values.contactEmail ?? "",
        };
        if (applicationId)
          run(() => updateApplication(applicationId, input), {
            success: "Application saved.",
            onSuccess: () => onDone?.(applicationId),
          });
        else
          run(() => createApplication(input), {
            success: "Application added.",
            onSuccess: (data) => onDone?.(data.id),
          });
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Company" htmlFor={`${prefix}-company`}>
          <Input
            id={`${prefix}-company`}
            value={values.companyName}
            onChange={(event) => set("companyName", event.target.value)}
            maxLength={200}
            required
          />
        </Field>
        <Field label="Internship title" htmlFor={`${prefix}-title`}>
          <Input
            id={`${prefix}-title`}
            value={values.title}
            onChange={(event) => set("title", event.target.value)}
            maxLength={300}
            required
          />
        </Field>
        <Field label="Status" htmlFor={`${prefix}-status`}>
          <Select
            id={`${prefix}-status`}
            value={values.status}
            onChange={(event) => set("status", event.target.value as ApplicationStatus)}
          >
            {APPLICATION_STATUSES.map((status) => (
              <option key={status} value={status}>
                {APPLICATION_STATUS_LABELS[status]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Resume version used" htmlFor={`${prefix}-resume`}>
          <Select
            id={`${prefix}-resume`}
            value={values.resumeVersionId ?? ""}
            onChange={(event) => set("resumeVersionId", event.target.value || null)}
          >
            <option value="">Not recorded</option>
            {resumes.map((resume) => (
              <option key={resume.id} value={resume.id}>
                {resume.label}
                {resume.isPrimary ? " (primary)" : ""}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Date applied" htmlFor={`${prefix}-applied`}>
          <Input
            id={`${prefix}-applied`}
            type="date"
            value={values.appliedAt ?? ""}
            onChange={(event) => set("appliedAt", event.target.value || null)}
          />
        </Field>
        <Field label="Application deadline" htmlFor={`${prefix}-deadline`}>
          <Input
            id={`${prefix}-deadline`}
            type="date"
            value={values.deadline ?? ""}
            onChange={(event) => set("deadline", event.target.value || null)}
          />
        </Field>
      </div>
      <Field label="Application link" htmlFor={`${prefix}-url`}>
        <Input
          id={`${prefix}-url`}
          type="url"
          inputMode="url"
          placeholder="https://"
          value={values.applicationUrl ?? ""}
          onChange={(event) => set("applicationUrl", event.target.value || null)}
          maxLength={1000}
        />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Contact name" htmlFor={`${prefix}-contact`}>
          <Input
            id={`${prefix}-contact`}
            value={values.contactName ?? ""}
            onChange={(event) => set("contactName", event.target.value || null)}
            maxLength={200}
          />
        </Field>
        <Field
          label="Contact email"
          htmlFor={`${prefix}-email`}
          hint="Stored for your reference only. Nothing is ever sent to it."
        >
          <Input
            id={`${prefix}-email`}
            type="email"
            value={values.contactEmail ?? ""}
            onChange={(event) => set("contactEmail", event.target.value || null)}
            maxLength={320}
          />
        </Field>
      </div>
      <Field label="Notes" htmlFor={`${prefix}-notes`}>
        <Textarea
          id={`${prefix}-notes`}
          rows={4}
          value={values.notes ?? ""}
          onChange={(event) => set("notes", event.target.value || null)}
          maxLength={8000}
        />
      </Field>
      <div className="flex justify-end gap-2">
        {footer}
        <Button
          type="submit"
          variant="primary"
          disabled={pending || values.companyName.trim() === "" || values.title.trim() === ""}
        >
          {pending ? "Saving…" : applicationId ? "Save changes" : "Add application"}
        </Button>
      </div>
    </form>
  );
}

"use client";

import { Plus, RotateCcw, Trash2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { resetResumeCorrections, saveResumeCorrections } from "@/app/(app)/resumes/actions";
import { useAction } from "@/components/shared/use-action";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/input";
import type { ResumeProfile } from "@/lib/domain/schemas";

const toLines = (items: string[]) => items.join("\n");
const fromLines = (text: string) =>
  text
    .split(/\n|,(?=\s)/)
    .map((item) => item.trim())
    .filter(Boolean);
const orNull = (value: string) => (value.trim() ? value.trim() : null);

function Section({
  title,
  hint,
  children,
  onAdd,
  addLabel,
}: {
  title: string;
  hint?: string;
  children: ReactNode;
  onAdd?: () => void;
  addLabel?: string;
}) {
  return (
    <fieldset className="border-border border-t pt-4">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <legend className="text-[13px] font-semibold">{title}</legend>
          {hint ? <p className="text-muted-foreground text-xs">{hint}</p> : null}
        </div>
        {onAdd ? (
          <Button size="sm" onClick={onAdd}>
            <Plus aria-hidden /> {addLabel}
          </Button>
        ) : null}
      </div>
      {children}
    </fieldset>
  );
}

function Row({ children, onRemove, label }: { children: ReactNode; onRemove: () => void; label: string }) {
  return (
    <div className="border-border mb-3 flex items-start gap-2 rounded-md border p-3">
      <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-2">{children}</div>
      <Button variant="ghost" size="icon" onClick={onRemove} aria-label={`Remove ${label}`}>
        <Trash2 aria-hidden />
      </Button>
    </div>
  );
}

const LIST_FIELDS = [
  ["technicalSkills", "Technical skills"],
  ["programmingLanguages", "Programming languages"],
  ["operatingSystems", "Operating systems"],
  ["tools", "Software tools"],
  ["coursework", "Relevant coursework"],
] as const;

/** Lets the user correct what was extracted. Saving never touches the uploaded file. */
export function ProfileEditor({
  versionId,
  initial,
  hasCorrections,
}: {
  versionId: string;
  initial: ResumeProfile;
  hasCorrections: boolean;
}) {
  const [profile, setProfile] = useState(initial);
  // Skill lists are edited as free text and only split into items on save, so typing a comma or newline is not disruptive.
  const [lists, setLists] = useState(
    () =>
      Object.fromEntries(LIST_FIELDS.map(([key]) => [key, toLines(initial[key])])) as Record<
        (typeof LIST_FIELDS)[number][0],
        string
      >,
  );
  const { pending, run } = useAction();

  const patch = <K extends keyof ResumeProfile>(key: K, value: ResumeProfile[K]) =>
    setProfile((current) => ({ ...current, [key]: value }));
  function patchItem<K extends "certifications" | "projects" | "experience" | "education">(
    key: K,
    index: number,
    change: Partial<ResumeProfile[K][number]>,
  ) {
    setProfile((current) => ({
      ...current,
      [key]: current[key].map((item, i) => (i === index ? { ...item, ...change } : item)),
    }));
  }
  function removeItem(key: "certifications" | "projects" | "experience" | "education", index: number) {
    setProfile((current) => ({ ...current, [key]: current[key].filter((_, i) => i !== index) }));
  }

  function save() {
    const next: ResumeProfile = { ...profile };
    for (const [key] of LIST_FIELDS) next[key] = fromLines(lists[key]);
    // Rows left without their required name are dropped rather than rejected.
    next.certifications = next.certifications.filter((item) => item.name.trim());
    next.projects = next.projects.filter((item) => item.name.trim());
    next.experience = next.experience.filter((item) => item.title.trim());
    next.education = next.education.filter((item) => item.institution.trim());
    run(() => saveResumeCorrections(versionId, next), {
      success: "Corrections saved. Analysis and matches were updated.",
    });
  }

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {(
          [
            ["name", "Name"],
            ["email", "Email"],
            ["phone", "Phone"],
            ["location", "Location"],
          ] as const
        ).map(([key, label]) => (
          <Field key={key} label={label} htmlFor={`contact-${key}`}>
            <Input
              id={`contact-${key}`}
              value={profile.contact[key] ?? ""}
              maxLength={300}
              onChange={(event) =>
                patch("contact", { ...profile.contact, [key]: orNull(event.target.value) })
              }
            />
          </Field>
        ))}
        <Field
          label="Links"
          htmlFor="contact-links"
          hint="One per line (LinkedIn, GitHub, portfolio)."
          className="sm:col-span-2"
        >
          <Textarea
            id="contact-links"
            value={toLines(profile.contact.links)}
            onChange={(event) =>
              patch("contact", {
                ...profile.contact,
                links: event.target.value
                  .split("\n")
                  .map((l) => l.trim())
                  .filter(Boolean)
                  .slice(0, 10),
              })
            }
            className="min-h-14"
          />
        </Field>
      </div>

      <Section title="Skills" hint="One per line. These drive match scores and the skills roadmap.">
        <div className="grid gap-3 sm:grid-cols-2">
          {LIST_FIELDS.map(([key, label]) => (
            <Field key={key} label={label} htmlFor={`list-${key}`}>
              <Textarea
                id={`list-${key}`}
                value={lists[key]}
                onChange={(event) => setLists((current) => ({ ...current, [key]: event.target.value }))}
                className="min-h-28 font-mono text-xs"
              />
            </Field>
          ))}
        </div>
      </Section>

      <Section
        title="Certifications"
        addLabel="Add certification"
        onAdd={() =>
          patch("certifications", [...profile.certifications, { name: "", issuer: null, date: null }])
        }
      >
        {profile.certifications.length === 0 ? (
          <p className="text-muted-foreground text-xs">None found.</p>
        ) : null}
        {profile.certifications.map((item, index) => (
          <Row
            key={index}
            label={item.name || "certification"}
            onRemove={() => removeItem("certifications", index)}
          >
            <Input
              aria-label="Certification name"
              placeholder="Name"
              value={item.name}
              maxLength={300}
              onChange={(e) => patchItem("certifications", index, { name: e.target.value })}
            />
            <Input
              aria-label="Issuer"
              placeholder="Issuer"
              value={item.issuer ?? ""}
              maxLength={300}
              onChange={(e) => patchItem("certifications", index, { issuer: orNull(e.target.value) })}
            />
            <Input
              aria-label="Date earned"
              placeholder="Date (e.g. May 2026)"
              value={item.date ?? ""}
              maxLength={300}
              onChange={(e) => patchItem("certifications", index, { date: orNull(e.target.value) })}
            />
          </Row>
        ))}
      </Section>

      <Section
        title="Education"
        addLabel="Add education"
        onAdd={() =>
          patch("education", [
            ...profile.education,
            { institution: "", degree: null, field: null, graduationDate: null, gpa: null },
          ])
        }
      >
        {profile.education.length === 0 ? <p className="text-muted-foreground text-xs">None found.</p> : null}
        {profile.education.map((item, index) => (
          <Row
            key={index}
            label={item.institution || "education entry"}
            onRemove={() => removeItem("education", index)}
          >
            <Input
              aria-label="Institution"
              placeholder="Institution"
              value={item.institution}
              maxLength={300}
              onChange={(e) => patchItem("education", index, { institution: e.target.value })}
            />
            <Input
              aria-label="Degree"
              placeholder="Degree (e.g. B.S.)"
              value={item.degree ?? ""}
              maxLength={300}
              onChange={(e) => patchItem("education", index, { degree: orNull(e.target.value) })}
            />
            <Input
              aria-label="Field of study"
              placeholder="Field of study"
              value={item.field ?? ""}
              maxLength={300}
              onChange={(e) => patchItem("education", index, { field: orNull(e.target.value) })}
            />
            <Input
              aria-label="Graduation date"
              placeholder="Graduation (e.g. May 2027)"
              value={item.graduationDate ?? ""}
              maxLength={300}
              onChange={(e) => patchItem("education", index, { graduationDate: orNull(e.target.value) })}
            />
            <Input
              aria-label="GPA"
              placeholder="GPA (optional)"
              value={item.gpa ?? ""}
              maxLength={300}
              onChange={(e) => patchItem("education", index, { gpa: orNull(e.target.value) })}
            />
          </Row>
        ))}
      </Section>

      <Section
        title="Work experience"
        addLabel="Add experience"
        onAdd={() =>
          patch("experience", [
            ...profile.experience,
            { title: "", organization: null, startDate: null, endDate: null, highlights: [] },
          ])
        }
      >
        {profile.experience.length === 0 ? (
          <p className="text-muted-foreground text-xs">None found.</p>
        ) : null}
        {profile.experience.map((item, index) => (
          <Row
            key={index}
            label={item.title || "experience entry"}
            onRemove={() => removeItem("experience", index)}
          >
            <Input
              aria-label="Job title"
              placeholder="Title"
              value={item.title}
              maxLength={300}
              onChange={(e) => patchItem("experience", index, { title: e.target.value })}
            />
            <Input
              aria-label="Organization"
              placeholder="Organization"
              value={item.organization ?? ""}
              maxLength={300}
              onChange={(e) => patchItem("experience", index, { organization: orNull(e.target.value) })}
            />
            <Input
              aria-label="Start date"
              placeholder="Start (e.g. Jun 2025)"
              value={item.startDate ?? ""}
              maxLength={300}
              onChange={(e) => patchItem("experience", index, { startDate: orNull(e.target.value) })}
            />
            <Input
              aria-label="End date"
              placeholder="End (or Present)"
              value={item.endDate ?? ""}
              maxLength={300}
              onChange={(e) => patchItem("experience", index, { endDate: orNull(e.target.value) })}
            />
            <Textarea
              aria-label="Highlights, one per line"
              placeholder="Highlights, one per line"
              className="sm:col-span-2"
              value={toLines(item.highlights)}
              onChange={(e) =>
                patchItem("experience", index, { highlights: e.target.value.split("\n").slice(0, 20) })
              }
            />
          </Row>
        ))}
      </Section>

      <Section
        title="Projects"
        addLabel="Add project"
        onAdd={() =>
          patch("projects", [...profile.projects, { name: "", description: null, technologies: [] }])
        }
      >
        {profile.projects.length === 0 ? <p className="text-muted-foreground text-xs">None found.</p> : null}
        {profile.projects.map((item, index) => (
          <Row key={index} label={item.name || "project"} onRemove={() => removeItem("projects", index)}>
            <Input
              aria-label="Project name"
              placeholder="Name"
              value={item.name}
              maxLength={300}
              onChange={(e) => patchItem("projects", index, { name: e.target.value })}
            />
            <Input
              aria-label="Technologies, comma separated"
              placeholder="Technologies, comma separated"
              value={item.technologies.join(", ")}
              onChange={(e) =>
                patchItem("projects", index, {
                  technologies: e.target.value.split(",").map((t) => t.trimStart()),
                })
              }
            />
            <Textarea
              aria-label="Description"
              placeholder="Description"
              className="sm:col-span-2"
              value={item.description ?? ""}
              maxLength={1500}
              onChange={(e) => patchItem("projects", index, { description: e.target.value || null })}
            />
          </Row>
        ))}
      </Section>

      <div className="border-border bg-surface sticky bottom-0 -mx-4 flex flex-wrap items-center justify-between gap-2 border-t px-4 py-3">
        <p className="text-muted-foreground text-xs">
          Saving updates this version&apos;s data only. Your uploaded file is not modified.
        </p>
        <div className="flex gap-2">
          {hasCorrections ? (
            <Button
              disabled={pending}
              onClick={() =>
                run(() => resetResumeCorrections(versionId), {
                  success: "Restored the original extraction.",
                  onSuccess: () => window.location.reload(),
                })
              }
            >
              <RotateCcw aria-hidden /> Restore original extraction
            </Button>
          ) : null}
          <Button type="submit" variant="primary" disabled={pending}>
            {pending ? "Saving…" : "Save corrections"}
          </Button>
        </div>
      </div>
    </form>
  );
}

"use client";

import { Pencil } from "lucide-react";
import { useState } from "react";
import { saveSkillProgress } from "@/app/(app)/roadmap/actions";
import { useAction } from "@/components/shared/use-action";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Field, Select, Textarea } from "@/components/ui/input";
import {
  PROFICIENCY_LABELS,
  SKILL_STATUSES,
  SKILL_STATUS_LABELS,
  type SkillStatus,
} from "@/lib/domain/enums";

export type EditableSkill = {
  id: string;
  name: string;
  status: SkillStatus;
  proficiency: number;
  notes: string | null;
  linkedProjects: string[];
};

/** Update status, proficiency, notes and linked projects for one skill. */
export function SkillEditor({ skill }: { skill: EditableSkill }) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState(skill.status);
  const [proficiency, setProficiency] = useState(skill.proficiency);
  const [notes, setNotes] = useState(skill.notes ?? "");
  const [projects, setProjects] = useState(skill.linkedProjects.join("\n"));
  const { pending, run } = useAction();

  function onOpenChange(next: boolean) {
    if (next) {
      setStatus(skill.status);
      setProficiency(skill.proficiency);
      setNotes(skill.notes ?? "");
      setProjects(skill.linkedProjects.join("\n"));
    }
    setOpen(next);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={`Update progress for ${skill.name}`}>
          <Pencil aria-hidden />
        </Button>
      </DialogTrigger>
      <DialogContent
        title={skill.name}
        description="Track where you are with this skill. This is your own record; add finished skills to your resume so matches reflect them."
      >
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            run(
              () =>
                saveSkillProgress({
                  skillId: skill.id,
                  status,
                  proficiency,
                  notes,
                  linkedProjects: projects
                    .split("\n")
                    .map((line) => line.trim())
                    .filter(Boolean)
                    .slice(0, 20),
                }),
              { success: "Progress saved.", onSuccess: () => setOpen(false) },
            );
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Status" htmlFor={`status-${skill.id}`}>
              <Select
                id={`status-${skill.id}`}
                value={status}
                onChange={(event) => setStatus(event.target.value as SkillStatus)}
              >
                {SKILL_STATUSES.map((value) => (
                  <option key={value} value={value}>
                    {SKILL_STATUS_LABELS[value]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Current proficiency" htmlFor={`proficiency-${skill.id}`}>
              <Select
                id={`proficiency-${skill.id}`}
                value={proficiency}
                onChange={(event) => setProficiency(Number(event.target.value))}
              >
                {PROFICIENCY_LABELS.map((label, value) => (
                  <option key={label} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Field
            label="Projects that show this skill"
            htmlFor={`projects-${skill.id}`}
            hint="One per line: a project name or a link."
          >
            <Textarea
              id={`projects-${skill.id}`}
              value={projects}
              onChange={(event) => setProjects(event.target.value)}
            />
          </Field>
          <Field label="Notes" htmlFor={`notes-${skill.id}`}>
            <Textarea
              id={`notes-${skill.id}`}
              value={notes}
              maxLength={4000}
              onChange={(event) => setNotes(event.target.value)}
            />
          </Field>
          <div className="flex justify-end gap-2">
            <DialogClose asChild>
              <Button>Cancel</Button>
            </DialogClose>
            <Button type="submit" variant="primary" disabled={pending}>
              {pending ? "Saving…" : "Save"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

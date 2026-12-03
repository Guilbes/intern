"use client";

import { Check, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { createGoal, deleteGoal, updateGoal } from "@/app/(app)/roadmap/actions";
import { ConfirmButton } from "@/components/shared/confirm-button";
import { useAction } from "@/components/shared/use-action";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { Meter } from "@/components/ui/misc";
import { formatDate } from "@/lib/dates";
import type { GoalStatus } from "@/lib/domain/enums";

export type Goal = {
  id: string;
  title: string;
  targetDate: string | null;
  status: GoalStatus;
  progress: number;
  notes: string | null;
  skillName: string | null;
  overdue: boolean;
};
export type SkillOption = { id: string; name: string };

function GoalForm({ goal, skills, onDone }: { goal?: Goal; skills: SkillOption[]; onDone: () => void }) {
  const [title, setTitle] = useState(goal?.title ?? "");
  const [skillId, setSkillId] = useState("");
  const [targetDate, setTargetDate] = useState(goal?.targetDate ?? "");
  const [notes, setNotes] = useState(goal?.notes ?? "");
  const [progress, setProgress] = useState(goal?.progress ?? 0);
  const [status, setStatus] = useState<GoalStatus>(goal?.status ?? "active");
  const { pending, run } = useAction();

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        run(
          () =>
            goal
              ? updateGoal({ id: goal.id, title, targetDate, notes, progress, status })
              : createGoal({ title, skillId: skillId || null, targetDate, notes }),
          {
            success: goal ? "Goal updated." : "Goal created.",
            onSuccess: onDone,
          },
        );
      }}
    >
      <Field label="Goal" htmlFor="goal-title">
        <Input
          id="goal-title"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          maxLength={200}
          required
          placeholder="e.g. Finish the Network+ course"
        />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        {goal ? (
          <Field label="Status" htmlFor="goal-status">
            <Select
              id="goal-status"
              value={status}
              onChange={(event) => setStatus(event.target.value as GoalStatus)}
            >
              <option value="active">Active</option>
              <option value="completed">Completed</option>
              <option value="abandoned">Set aside</option>
            </Select>
          </Field>
        ) : (
          <Field label="Related skill (optional)" htmlFor="goal-skill">
            <Select id="goal-skill" value={skillId} onChange={(event) => setSkillId(event.target.value)}>
              <option value="">None</option>
              {skills.map((skill) => (
                <option key={skill.id} value={skill.id}>
                  {skill.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field label="Target date (optional)" htmlFor="goal-date">
          <Input
            id="goal-date"
            type="date"
            value={targetDate}
            onChange={(event) => setTargetDate(event.target.value)}
          />
        </Field>
      </div>
      {goal ? (
        <Field
          label={`Progress: ${progress}%`}
          htmlFor="goal-progress"
          hint="Reaching 100% marks the goal as completed."
        >
          <input
            id="goal-progress"
            type="range"
            min={0}
            max={100}
            step={5}
            value={progress}
            onChange={(event) => setProgress(Number(event.target.value))}
            className="accent-[var(--series-1)]"
          />
        </Field>
      ) : null}
      <Field label="Notes" htmlFor="goal-notes">
        <Textarea
          id="goal-notes"
          value={notes}
          maxLength={4000}
          onChange={(event) => setNotes(event.target.value)}
        />
      </Field>
      <div className="flex justify-end gap-2">
        <DialogClose asChild>
          <Button>Cancel</Button>
        </DialogClose>
        <Button type="submit" variant="primary" disabled={pending || title.trim().length === 0}>
          {pending ? "Saving…" : goal ? "Save" : "Create goal"}
        </Button>
      </div>
    </form>
  );
}

function GoalRow({ goal, skills }: { goal: Goal; skills: SkillOption[] }) {
  const [open, setOpen] = useState(false);
  const { pending, run } = useAction();
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
      <div className="min-w-0 flex-1 basis-56">
        <p className="flex flex-wrap items-center gap-2 text-[13px] font-medium">
          <span className={goal.status === "abandoned" ? "text-muted-foreground line-through" : undefined}>
            {goal.title}
          </span>
          {goal.status === "completed" ? (
            <Badge tone="good">
              <Check aria-hidden /> Completed
            </Badge>
          ) : goal.status === "abandoned" ? (
            <Badge>Set aside</Badge>
          ) : goal.overdue ? (
            <Badge tone="warning">Past target date</Badge>
          ) : null}
        </p>
        <p className="text-muted-foreground text-xs">
          {[goal.skillName, goal.targetDate ? `Target ${formatDate(goal.targetDate)}` : "No target date"]
            .filter(Boolean)
            .join(" · ")}
        </p>
        {goal.notes ? <p className="text-muted-foreground mt-1 line-clamp-2 text-xs">{goal.notes}</p> : null}
      </div>
      <div className="flex w-40 items-center gap-2">
        <Meter
          value={goal.progress}
          label={`${goal.title} progress`}
          tone={goal.status === "completed" ? "good" : "series"}
        />
        <span className="tabular text-muted-foreground w-9 text-right text-xs">{goal.progress}%</span>
      </div>
      <div className="flex items-center gap-1">
        {goal.status === "active" ? (
          <Button
            size="sm"
            disabled={pending}
            onClick={() =>
              run(
                () =>
                  updateGoal({
                    id: goal.id,
                    title: goal.title,
                    targetDate: goal.targetDate,
                    notes: goal.notes,
                    progress: 100,
                    status: "completed",
                  }),
                { success: "Goal completed." },
              )
            }
          >
            <Check aria-hidden /> Complete
          </Button>
        ) : null}
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button size="sm" variant="ghost">
              Edit
            </Button>
          </DialogTrigger>
          <DialogContent title="Edit goal">
            <GoalForm goal={goal} skills={skills} onDone={() => setOpen(false)} />
          </DialogContent>
        </Dialog>
        <ConfirmButton
          action={() => deleteGoal(goal.id)}
          title={`Delete "${goal.title}"?`}
          description="The goal and its notes are permanently deleted."
          confirmLabel="Delete goal"
          success="Goal deleted."
          size="icon"
          ariaLabel={`Delete ${goal.title}`}
        >
          <Trash2 aria-hidden />
        </ConfirmButton>
      </div>
    </li>
  );
}

export function GoalsPanel({ goals, skills }: { goals: Goal[]; skills: SkillOption[] }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <p className="text-muted-foreground text-[13px]">
          {goals.length === 0
            ? "No goals yet. Create one for a skill you want to build."
            : `${goals.filter((goal) => goal.status === "active").length} active, ${goals.filter((goal) => goal.status === "completed").length} completed`}
        </p>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button size="sm">
              <Plus aria-hidden /> New goal
            </Button>
          </DialogTrigger>
          <DialogContent title="New learning goal">
            <GoalForm skills={skills} onDone={() => setOpen(false)} />
          </DialogContent>
        </Dialog>
      </div>
      {goals.length > 0 ? (
        <ul className="divide-border mt-2 divide-y">
          {goals.map((goal) => (
            <GoalRow key={`${goal.id}-${goal.progress}-${goal.status}`} goal={goal} skills={skills} />
          ))}
        </ul>
      ) : null}
    </div>
  );
}

"use client";

import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { addApplicationEvent, deleteApplicationEvent } from "@/app/(app)/applications/actions";
import { ConfirmButton } from "@/components/shared/confirm-button";
import { useAction } from "@/components/shared/use-action";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/input";

type Kind = "interview" | "follow_up" | "note";
const KIND_LABELS: Record<Kind, string> = {
  interview: "Interview",
  follow_up: "Follow-up reminder",
  note: "Note",
};
const DEFAULT_TITLES: Record<Kind, string> = {
  interview: "Interview",
  follow_up: "Follow up on application",
  note: "",
};

export function AddEventDialog({ applicationId }: { applicationId: string }) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<Kind>("interview");
  const [title, setTitle] = useState(DEFAULT_TITLES.interview);
  const [scheduledAt, setScheduledAt] = useState("");
  const [notes, setNotes] = useState("");
  const { pending, run } = useAction();

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm">
          <Plus aria-hidden /> Add event
        </Button>
      </DialogTrigger>
      <DialogContent
        title="Add an interview, reminder or note"
        description="Interviews and follow-up reminders appear on your calendar, and you are reminded the day before."
      >
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            run(
              () =>
                addApplicationEvent({
                  applicationId,
                  kind,
                  title,
                  scheduledAt: kind === "note" && !scheduledAt ? null : scheduledAt,
                  // getTimezoneOffset is evaluated for the chosen moment so daylight saving is handled.
                  timezoneOffsetMinutes: scheduledAt ? new Date(scheduledAt).getTimezoneOffset() : 0,
                  notes,
                }),
              {
                success: `${KIND_LABELS[kind]} added.`,
                onSuccess: () => {
                  setOpen(false);
                  setScheduledAt("");
                  setNotes("");
                },
              },
            );
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Type" htmlFor="event-kind">
              <Select
                id="event-kind"
                value={kind}
                onChange={(event) => {
                  const next = event.target.value as Kind;
                  if (title === DEFAULT_TITLES[kind]) setTitle(DEFAULT_TITLES[next]);
                  setKind(next);
                }}
              >
                {(Object.keys(KIND_LABELS) as Kind[]).map((value) => (
                  <option key={value} value={value}>
                    {KIND_LABELS[value]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field
              label={kind === "note" ? "Date and time (optional)" : "Date and time"}
              htmlFor="event-when"
              hint="In your local time."
            >
              <Input
                id="event-when"
                type="datetime-local"
                value={scheduledAt}
                onChange={(event) => setScheduledAt(event.target.value)}
                required={kind !== "note"}
              />
            </Field>
          </div>
          <Field label="Title" htmlFor="event-title">
            <Input
              id="event-title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={200}
              required
              placeholder={kind === "note" ? "e.g. Spoke with a recruiter at the career fair" : undefined}
            />
          </Field>
          <Field label="Notes" htmlFor="event-notes">
            <Textarea
              id="event-notes"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              maxLength={4000}
            />
          </Field>
          <div className="flex justify-end gap-2">
            <DialogClose asChild>
              <Button>Cancel</Button>
            </DialogClose>
            <Button type="submit" variant="primary" disabled={pending || title.trim() === ""}>
              {pending ? "Saving…" : "Add"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function DeleteEventButton({
  eventId,
  applicationId,
  title,
}: {
  eventId: string;
  applicationId: string;
  title: string;
}) {
  return (
    <ConfirmButton
      action={() => deleteApplicationEvent(eventId, applicationId)}
      title={`Delete "${title}"?`}
      description="This entry is removed from the application's history and your calendar."
      confirmLabel="Delete"
      success="Entry deleted."
      size="icon"
      ariaLabel={`Delete ${title}`}
    >
      <Trash2 aria-hidden />
    </ConfirmButton>
  );
}

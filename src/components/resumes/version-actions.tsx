"use client";

import { Download, MoreHorizontal, Pencil, Star, Trash2 } from "lucide-react";
import { useState } from "react";
import { useAction } from "@/components/shared/use-action";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field, Input } from "@/components/ui/input";
import { deleteResumeVersion, renameResumeVersion, setPrimaryResume } from "@/app/(app)/resumes/actions";

export function VersionActions({
  versionId,
  label,
  isPrimary,
  canBePrimary,
  redirectAfterDelete = false,
}: {
  versionId: string;
  label: string;
  isPrimary: boolean;
  canBePrimary: boolean;
  redirectAfterDelete?: boolean;
}) {
  const { pending, run } = useAction();
  const [dialog, setDialog] = useState<"rename" | "delete" | null>(null);
  const [name, setName] = useState(label);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" aria-label={`Actions for ${label}`} disabled={pending}>
            <MoreHorizontal aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {!isPrimary && canBePrimary ? (
            <DropdownMenuItem
              onSelect={() =>
                run(() => setPrimaryResume(versionId), {
                  success: `"${label}" is now your primary resume. Matches were recalculated.`,
                })
              }
            >
              <Star aria-hidden /> Set as primary
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem
            onSelect={() => {
              setName(label);
              setDialog("rename");
            }}
          >
            <Pencil aria-hidden /> Rename
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <a href={`/api/resumes/${versionId}/file`}>
              <Download aria-hidden /> Download original
            </a>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => setDialog("delete")} className="text-destructive">
            <Trash2 aria-hidden /> Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={dialog === "rename"} onOpenChange={(open) => setDialog(open ? "rename" : null)}>
        <DialogContent title="Rename version" className="max-w-md">
          <form
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              run(() => renameResumeVersion(versionId, name), {
                success: "Renamed.",
                onSuccess: () => setDialog(null),
              });
            }}
          >
            <Field label="Name" htmlFor={`rename-${versionId}`}>
              <Input
                id={`rename-${versionId}`}
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={120}
                required
                autoFocus
              />
            </Field>
            <div className="flex justify-end gap-2">
              <DialogClose asChild>
                <Button>Cancel</Button>
              </DialogClose>
              <Button type="submit" variant="primary" disabled={pending || name.trim().length === 0}>
                Save
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={dialog === "delete"} onOpenChange={(open) => setDialog(open ? "delete" : null)}>
        <DialogContent
          title={`Delete "${label}"?`}
          description={
            isPrimary
              ? "The file and everything extracted from it are permanently deleted. Your most recent other version becomes primary and matches are recalculated."
              : "The file and everything extracted from it are permanently deleted."
          }
          className="max-w-md"
        >
          <div className="flex justify-end gap-2">
            <DialogClose asChild>
              <Button>Cancel</Button>
            </DialogClose>
            <Button
              variant="destructive"
              disabled={pending}
              onClick={() =>
                run(() => deleteResumeVersion(versionId, redirectAfterDelete), {
                  success: "Resume version deleted.",
                  onSuccess: () => setDialog(null),
                })
              }
            >
              Delete version
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

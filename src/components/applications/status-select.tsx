"use client";

import { setApplicationStatus } from "@/app/(app)/applications/actions";
import { useAction } from "@/components/shared/use-action";
import { Select } from "@/components/ui/input";
import { APPLICATION_STATUSES, APPLICATION_STATUS_LABELS, type ApplicationStatus } from "@/lib/domain/enums";

/** Change an application's status in place. Each change is added to the application's history. */
export function StatusSelect({
  applicationId,
  status,
  label,
}: {
  applicationId: string;
  status: ApplicationStatus;
  label: string;
}) {
  const { pending, run } = useAction();
  return (
    <Select
      aria-label={`Status of ${label}`}
      className="h-8 w-44 text-[13px]"
      value={status}
      disabled={pending}
      onChange={(event) => {
        const next = event.target.value as ApplicationStatus;
        run(() => setApplicationStatus(applicationId, next), {
          success: `Status set to ${APPLICATION_STATUS_LABELS[next]}.`,
        });
      }}
    >
      {APPLICATION_STATUSES.map((value) => (
        <option key={value} value={value}>
          {APPLICATION_STATUS_LABELS[value]}
        </option>
      ))}
    </Select>
  );
}

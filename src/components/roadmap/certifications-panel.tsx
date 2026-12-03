"use client";

import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { deleteCertification, saveCertification } from "@/app/(app)/roadmap/actions";
import { ConfirmButton } from "@/components/shared/confirm-button";
import { ExternalLink } from "@/components/shared/external-link";
import { useAction } from "@/components/shared/use-action";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/input";
import { formatDate } from "@/lib/dates";
import type { CertificationStatus, Tone } from "@/lib/domain/enums";

export type Certification = {
  id: string;
  name: string;
  issuer: string | null;
  status: CertificationStatus;
  targetDate: string | null;
  earnedAt: string | null;
  credentialUrl: string | null;
};

const STATUS: Record<CertificationStatus, { label: string; tone: Tone }> = {
  planned: { label: "Planned", tone: "neutral" },
  in_progress: { label: "Studying", tone: "info" },
  earned: { label: "Earned", tone: "good" },
};

function CertificationForm({ certification, onDone }: { certification?: Certification; onDone: () => void }) {
  const [name, setName] = useState(certification?.name ?? "");
  const [issuer, setIssuer] = useState(certification?.issuer ?? "");
  const [status, setStatus] = useState<CertificationStatus>(certification?.status ?? "planned");
  const [targetDate, setTargetDate] = useState(certification?.targetDate ?? "");
  const [earnedAt, setEarnedAt] = useState(certification?.earnedAt ?? "");
  const [credentialUrl, setCredentialUrl] = useState(certification?.credentialUrl ?? "");
  const { pending, run } = useAction();
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        run(
          () =>
            saveCertification({
              id: certification?.id,
              name,
              issuer,
              status,
              targetDate,
              earnedAt,
              credentialUrl,
            }),
          { success: certification ? "Certification updated." : "Certification added.", onSuccess: onDone },
        );
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Certification" htmlFor="cert-name">
          <Input
            id="cert-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={200}
            required
            placeholder="e.g. CompTIA Security+"
          />
        </Field>
        <Field label="Issuer" htmlFor="cert-issuer">
          <Input
            id="cert-issuer"
            value={issuer}
            onChange={(event) => setIssuer(event.target.value)}
            maxLength={200}
            placeholder="e.g. CompTIA"
          />
        </Field>
        <Field label="Status" htmlFor="cert-status">
          <Select
            id="cert-status"
            value={status}
            onChange={(event) => setStatus(event.target.value as CertificationStatus)}
          >
            <option value="planned">Planned</option>
            <option value="in_progress">Studying</option>
            <option value="earned">Earned</option>
          </Select>
        </Field>
        {status === "earned" ? (
          <Field label="Date earned" htmlFor="cert-earned">
            <Input
              id="cert-earned"
              type="date"
              value={earnedAt}
              onChange={(event) => setEarnedAt(event.target.value)}
            />
          </Field>
        ) : (
          <Field label="Target date" htmlFor="cert-target">
            <Input
              id="cert-target"
              type="date"
              value={targetDate}
              onChange={(event) => setTargetDate(event.target.value)}
            />
          </Field>
        )}
      </div>
      <Field label="Credential link (optional)" htmlFor="cert-url">
        <Input
          id="cert-url"
          type="url"
          value={credentialUrl}
          onChange={(event) => setCredentialUrl(event.target.value)}
          maxLength={500}
          placeholder="https://"
        />
      </Field>
      <div className="flex justify-end gap-2">
        <DialogClose asChild>
          <Button>Cancel</Button>
        </DialogClose>
        <Button type="submit" variant="primary" disabled={pending || name.trim().length === 0}>
          {pending ? "Saving…" : "Save"}
        </Button>
      </div>
    </form>
  );
}

function CertificationRow({ certification }: { certification: Certification }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-2.5">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2 text-[13px] font-medium">
          {certification.name}
          <Badge tone={STATUS[certification.status].tone}>{STATUS[certification.status].label}</Badge>
        </p>
        <p className="text-muted-foreground text-xs">
          {[
            certification.issuer,
            certification.status === "earned"
              ? certification.earnedAt
                ? `Earned ${formatDate(certification.earnedAt)}`
                : null
              : certification.targetDate
                ? `Target ${formatDate(certification.targetDate)}`
                : null,
          ]
            .filter(Boolean)
            .join(" · ") || "No details"}
          {certification.credentialUrl ? (
            <>
              {" · "}
              <ExternalLink href={certification.credentialUrl}>Credential</ExternalLink>
            </>
          ) : null}
        </p>
      </div>
      <div className="flex items-center gap-1">
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button size="sm" variant="ghost">
              Edit
            </Button>
          </DialogTrigger>
          <DialogContent title="Edit certification">
            <CertificationForm certification={certification} onDone={() => setOpen(false)} />
          </DialogContent>
        </Dialog>
        <ConfirmButton
          action={() => deleteCertification(certification.id)}
          title={`Delete "${certification.name}"?`}
          description="This removes it from your roadmap only."
          confirmLabel="Delete"
          success="Certification deleted."
          size="icon"
          ariaLabel={`Delete ${certification.name}`}
        >
          <Trash2 aria-hidden />
        </ConfirmButton>
      </div>
    </li>
  );
}

export function CertificationsPanel({ certifications }: { certifications: Certification[] }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <p className="text-muted-foreground text-[13px]">
          {certifications.length === 0
            ? "Track certifications you plan to earn or already hold."
            : `${certifications.filter((c) => c.status === "earned").length} earned, ${certifications.filter((c) => c.status !== "earned").length} in the works`}
        </p>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button size="sm">
              <Plus aria-hidden /> Add certification
            </Button>
          </DialogTrigger>
          <DialogContent title="Add certification">
            <CertificationForm onDone={() => setOpen(false)} />
          </DialogContent>
        </Dialog>
      </div>
      {certifications.length > 0 ? (
        <ul className="divide-border mt-2 divide-y">
          {certifications.map((certification) => (
            <CertificationRow
              key={`${certification.id}-${certification.status}`}
              certification={certification}
            />
          ))}
        </ul>
      ) : null}
    </div>
  );
}

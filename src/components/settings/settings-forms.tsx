"use client";

import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import {
  deleteAccount,
  followCompany,
  saveNotificationSettings,
  savePreferences,
  saveProfile,
  unfollowCompany,
  type ProfileInput,
} from "@/app/(app)/settings/actions";
import { ConfirmButton } from "@/components/shared/confirm-button";
import { ExternalLink } from "@/components/shared/external-link";
import { useAction } from "@/components/shared/use-action";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/input";
import {
  ARRANGEMENT_LABELS,
  CATEGORY_LABELS,
  INTERNSHIP_CATEGORIES,
  NOTIFICATION_TYPES,
  NOTIFICATION_TYPE_LABELS,
  type InternshipCategory,
  type NotificationType,
  type WorkArrangement,
} from "@/lib/domain/enums";

const DEGREE_LABELS = {
  high_school: "High school",
  associate: "Associate degree",
  bachelor: "Bachelor's degree",
  master: "Master's degree",
  doctorate: "Doctorate",
  bootcamp: "Bootcamp or certificate program",
  other: "Other",
} as const;
const AUTHORIZATION_LABELS = {
  us_citizen: "U.S. citizen",
  permanent_resident: "U.S. permanent resident",
  visa_no_sponsorship: "Visa holder, no sponsorship needed",
  visa_requires_sponsorship: "Visa holder, sponsorship required",
  other: "Other",
} as const;

function toggle<T>(list: T[], value: T, on: boolean): T[] {
  return on ? [...new Set([...list, value])] : list.filter((item) => item !== value);
}

export function ProfileForm({ initial }: { initial: ProfileInput }) {
  const [values, setValues] = useState(initial);
  const { pending, run } = useAction();
  const set = <K extends keyof ProfileInput>(key: K, value: ProfileInput[K]) =>
    setValues((current) => ({ ...current, [key]: value }));
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        run(() => saveProfile(values), { success: "Profile saved. Match scores were recalculated." });
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Full name" htmlFor="profile-name">
          <Input
            id="profile-name"
            value={values.fullName}
            maxLength={120}
            autoComplete="name"
            onChange={(event) => set("fullName", event.target.value)}
          />
        </Field>
        <Field label="Location" htmlFor="profile-location" hint="City and state, for example Columbus, OH.">
          <Input
            id="profile-location"
            value={values.location}
            maxLength={160}
            onChange={(event) => set("location", event.target.value)}
          />
        </Field>
        <Field label="School" htmlFor="profile-school">
          <Input
            id="profile-school"
            value={values.school}
            maxLength={160}
            onChange={(event) => set("school", event.target.value)}
          />
        </Field>
        <Field label="Major or program" htmlFor="profile-major">
          <Input
            id="profile-major"
            value={values.major}
            maxLength={160}
            onChange={(event) => set("major", event.target.value)}
          />
        </Field>
        <Field label="Degree level" htmlFor="profile-degree">
          <Select
            id="profile-degree"
            value={values.degreeLevel ?? ""}
            onChange={(event) =>
              set("degreeLevel", (event.target.value || null) as ProfileInput["degreeLevel"])
            }
          >
            <option value="">Not specified</option>
            {Object.entries(DEGREE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Expected graduation date" htmlFor="profile-graduation">
          <Input
            id="profile-graduation"
            type="date"
            value={values.graduationDate ?? ""}
            onChange={(event) => set("graduationDate", event.target.value || null)}
          />
        </Field>
        <Field
          label="Work authorization"
          htmlFor="profile-authorization"
          hint="Used only to flag postings that state a citizenship or sponsorship requirement."
        >
          <Select
            id="profile-authorization"
            value={values.workAuthorization ?? ""}
            onChange={(event) =>
              set("workAuthorization", (event.target.value || null) as ProfileInput["workAuthorization"])
            }
          >
            <option value="">Prefer not to say</option>
            {Object.entries(AUTHORIZATION_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <Field
        label="Career goal"
        htmlFor="profile-goal"
        hint="Shared with the career assistant so its suggestions fit what you want."
      >
        <Textarea
          id="profile-goal"
          rows={3}
          value={values.careerGoal}
          maxLength={1000}
          onChange={(event) => set("careerGoal", event.target.value)}
        />
      </Field>
      <div className="flex justify-end">
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? "Saving…" : "Save profile"}
        </Button>
      </div>
    </form>
  );
}

export function PreferencesForm({
  initial,
}: {
  initial: {
    categories: InternshipCategory[];
    arrangements: WorkArrangement[];
    locations: string[];
    strongMatchThreshold: number;
  };
}) {
  const [categories, setCategories] = useState(initial.categories);
  const [arrangements, setArrangements] = useState(initial.arrangements);
  const [locations, setLocations] = useState(initial.locations.join("\n"));
  const [threshold, setThreshold] = useState(initial.strongMatchThreshold);
  const { pending, run } = useAction();
  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        run(
          () =>
            savePreferences({
              categories,
              arrangements,
              locations: locations
                .split(/[\n;]/)
                .map((line) => line.trim())
                .filter(Boolean),
              strongMatchThreshold: threshold,
            }),
          { success: "Preferences saved. Match scores were recalculated." },
        );
      }}
    >
      <fieldset>
        <legend className="text-[13px] font-medium">Types of internship</legend>
        <p className="text-muted-foreground mt-0.5 text-xs">
          Your dashboard, roadmap and reports only count listings in these categories.
        </p>
        <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {INTERNSHIP_CATEGORIES.map((category) => (
            <label key={category} className="flex items-center gap-2 text-[13px]">
              <Checkbox
                checked={categories.includes(category)}
                onChange={(event) => setCategories(toggle(categories, category, event.target.checked))}
              />
              {CATEGORY_LABELS[category]}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="text-[13px] font-medium">Work arrangement</legend>
        <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
          {(["remote", "hybrid", "onsite"] as const).map((arrangement) => (
            <label key={arrangement} className="flex items-center gap-2 text-[13px]">
              <Checkbox
                checked={arrangements.includes(arrangement)}
                onChange={(event) => setArrangements(toggle(arrangements, arrangement, event.target.checked))}
              />
              {ARRANGEMENT_LABELS[arrangement]}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field
          label="Preferred locations"
          htmlFor="preferences-locations"
          hint="One per line, up to 15. Leave empty if anywhere is fine."
        >
          <Textarea
            id="preferences-locations"
            rows={3}
            value={locations}
            onChange={(event) => setLocations(event.target.value)}
            placeholder={"Columbus, OH\nChicago, IL"}
          />
        </Field>
        <Field
          label="Strong match threshold"
          htmlFor="preferences-threshold"
          hint="Match scores at or above this (40 to 95) count as strong matches and trigger a notification."
        >
          <Input
            id="preferences-threshold"
            type="number"
            min={40}
            max={95}
            step={1}
            value={threshold}
            onChange={(event) => setThreshold(Number(event.target.value))}
            className="w-28"
          />
        </Field>
      </div>
      <div className="flex justify-end">
        <Button
          type="submit"
          variant="primary"
          disabled={pending || categories.length === 0 || arrangements.length === 0}
        >
          {pending ? "Saving…" : "Save preferences"}
        </Button>
      </div>
    </form>
  );
}

export function NotificationSettingsForm({
  initial,
  emailConfigured,
}: {
  initial: { emailNotifications: boolean; weeklyResearchEnabled: boolean; mutedTypes: NotificationType[] };
  emailConfigured: boolean;
}) {
  const [email, setEmail] = useState(initial.emailNotifications);
  const [weekly, setWeekly] = useState(initial.weeklyResearchEnabled);
  const [muted, setMuted] = useState(initial.mutedTypes);
  const { pending, run } = useAction();
  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        run(
          () =>
            saveNotificationSettings({
              emailNotifications: email,
              weeklyResearchEnabled: weekly,
              mutedTypes: muted,
            }),
          { success: "Notification settings saved." },
        );
      }}
    >
      <label className="flex items-start gap-2 text-[13px]">
        <Checkbox className="mt-0.5" checked={weekly} onChange={(event) => setWeekly(event.target.checked)} />
        <span>
          <span className="font-medium">Include me in the weekly research run</span>
          <span className="text-muted-foreground block text-xs">
            Every week your matches are recalculated against newly verified listings and a weekly report is
            written for you.
          </span>
        </span>
      </label>
      <label className="flex items-start gap-2 text-[13px]">
        <Checkbox className="mt-0.5" checked={email} onChange={(event) => setEmail(event.target.checked)} />
        <span>
          <span className="font-medium">Also send notifications to my email address</span>
          <span className="text-muted-foreground block text-xs">
            {emailConfigured
              ? "A summary email is sent when there are new notifications."
              : "Email delivery is not configured on this server, so nothing will be emailed even with this turned on. In-app notifications still work."}
          </span>
        </span>
      </label>
      <fieldset>
        <legend className="text-[13px] font-medium">Notify me about</legend>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {NOTIFICATION_TYPES.map((type) => (
            <label key={type} className="flex items-center gap-2 text-[13px]">
              <Checkbox
                checked={!muted.includes(type)}
                onChange={(event) => setMuted(toggle(muted, type, !event.target.checked))}
              />
              {NOTIFICATION_TYPE_LABELS[type]}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex justify-end">
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? "Saving…" : "Save notification settings"}
        </Button>
      </div>
    </form>
  );
}

export type FollowedCompany = {
  id: string;
  name: string;
  careersUrl: string | null;
  sourceStatus: string;
  sourceError: string | null;
  lastResearchedAt: string | null;
  activeListings: number;
};

export function FollowedCompanies({ companies }: { companies: FollowedCompany[] }) {
  const [address, setAddress] = useState("");
  const { pending, run } = useAction();
  return (
    <div className="flex flex-col gap-4">
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          run(() => followCompany(address), {
            onSuccess: (data) => {
              setAddress("");
              toast.success(
                `Following ${data.name}. Its board currently lists ${data.openPostings} open ${data.openPostings === 1 ? "posting" : "postings"}; internships among them are added on the next research run.`,
              );
            },
          });
        }}
      >
        <Field
          label="Company job board address"
          htmlFor="company-address"
          className="min-w-64 flex-1"
          hint="A link to the company's own board on Greenhouse, Lever or Ashby, for example https://boards.greenhouse.io/companyname. It is checked before it is saved."
        >
          <Input
            id="company-address"
            value={address}
            onChange={(event) => setAddress(event.target.value)}
            maxLength={500}
            placeholder="https://jobs.lever.co/companyname"
            required
          />
        </Field>
        <Button type="submit" disabled={pending || address.trim() === ""} className="mb-[22px]">
          <Plus aria-hidden /> {pending ? "Checking board…" : "Follow company"}
        </Button>
      </form>
      {companies.length === 0 ? (
        <p className="text-muted-foreground text-[13px]">
          You are not following any companies. Followed companies are checked first in every research run you
          start.
        </p>
      ) : (
        <ul className="divide-border divide-y">
          {companies.map((company) => (
            <li key={company.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 text-[13px] font-medium">
                  {company.name}
                  {company.sourceStatus === "ok" ? (
                    <Badge tone="good">Board readable</Badge>
                  ) : company.sourceStatus === "unchecked" ? (
                    <Badge>Not researched yet</Badge>
                  ) : (
                    <Badge tone="warning" title={company.sourceError ?? undefined}>
                      {company.sourceStatus === "not_found" ? "Board no longer found" : "Last read failed"}
                    </Badge>
                  )}
                </p>
                <p className="text-muted-foreground text-xs">
                  {company.activeListings} active{" "}
                  {company.activeListings === 1 ? "internship" : "internships"} stored
                  {company.careersUrl ? (
                    <>
                      {" · "}
                      <ExternalLink href={company.careersUrl}>Official job board</ExternalLink>
                    </>
                  ) : null}
                </p>
              </div>
              <ConfirmButton
                action={() => unfollowCompany(company.id)}
                title={`Stop following ${company.name}?`}
                description="The company stays in the shared catalog and its listings remain visible. It just stops being prioritised in your research runs."
                confirmLabel="Unfollow"
                success="Company unfollowed."
                size="icon"
                ariaLabel={`Unfollow ${company.name}`}
              >
                <Trash2 aria-hidden />
              </ConfirmButton>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function DeleteAccount() {
  const [open, setOpen] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const { pending, run } = useAction();
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setConfirmation("");
      }}
    >
      <DialogTrigger asChild>
        <Button variant="destructive">Delete my account</Button>
      </DialogTrigger>
      <DialogContent
        title="Delete your account?"
        description="This permanently deletes your uploaded resume files, extracted resume data, match scores, applications, roadmap, reports, notifications and assistant conversation. It cannot be undone."
        className="max-w-md"
      >
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            run(() => deleteAccount(confirmation));
          }}
        >
          <Field label="Type DELETE to confirm" htmlFor="delete-confirmation">
            <Input
              id="delete-confirmation"
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
              autoComplete="off"
            />
          </Field>
          <div className="flex justify-end gap-2">
            <DialogClose asChild>
              <Button>Cancel</Button>
            </DialogClose>
            <Button
              type="submit"
              variant="destructive"
              disabled={pending || confirmation.trim() !== "DELETE"}
            >
              {pending ? "Deleting…" : "Permanently delete account"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

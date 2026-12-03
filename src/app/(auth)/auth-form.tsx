"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { SubmitButton } from "@/components/shared/submit-button";
import { Field, Input } from "@/components/ui/input";
import type { ActionResult } from "@/lib/result";

type AuthAction = (previous: ActionResult | null, formData: FormData) => Promise<ActionResult>;

type FieldSpec = { name: string; label: string; type: string; autoComplete: string; hint?: string };

const FIELDS = {
  fullName: { name: "fullName", label: "Full name", type: "text", autoComplete: "name" },
  email: { name: "email", label: "Email", type: "email", autoComplete: "email" },
  password: { name: "password", label: "Password", type: "password", autoComplete: "current-password" },
  newPassword: {
    name: "password",
    label: "Password",
    type: "password",
    autoComplete: "new-password",
    hint: "At least 8 characters.",
  },
} satisfies Record<string, FieldSpec>;

export function AuthForm({
  action,
  fields,
  submitLabel,
  next,
  notice,
}: {
  action: AuthAction;
  fields: Array<keyof typeof FIELDS>;
  submitLabel: string;
  next?: string;
  notice?: string;
}) {
  const [state, formAction] = useActionState(action, null);
  // React clears uncontrolled fields after a form action. Name and email are kept in state so a
  // failed attempt does not make the person retype them; passwords are deliberately cleared.
  const [kept, setKept] = useState<Record<string, string>>({});
  const fieldErrors = state && !state.ok ? state.fieldErrors : undefined;

  if (state?.ok && state.message) {
    return (
      <p className="bg-good-surface text-good rounded-md px-3 py-2 text-[13px]" role="status">
        {state.message}
      </p>
    );
  }

  return (
    <form action={formAction} className="flex flex-col gap-4" noValidate>
      {notice ? (
        <p className="bg-warning-surface text-warning rounded-md px-3 py-2 text-[13px]" role="status">
          {notice}
        </p>
      ) : null}
      {next ? <input type="hidden" name="next" value={next} /> : null}
      {fields.map((key) => {
        const field: FieldSpec = FIELDS[key];
        const error = fieldErrors?.[field.name]?.[0];
        return (
          <Field key={key} label={field.label} htmlFor={field.name} hint={field.hint} error={error}>
            <Input
              id={field.name}
              name={field.name}
              type={field.type}
              autoComplete={field.autoComplete}
              required
              aria-invalid={Boolean(error)}
              {...(field.type === "password"
                ? {}
                : {
                    value: kept[field.name] ?? "",
                    onChange: (event: React.ChangeEvent<HTMLInputElement>) =>
                      setKept((current) => ({ ...current, [field.name]: event.target.value })),
                  })}
            />
          </Field>
        );
      })}
      {state && !state.ok && !state.fieldErrors ? (
        <p className="text-destructive text-[13px]" role="alert">
          {state.error}
        </p>
      ) : null}
      <SubmitButton size="lg" className="w-full">
        {submitLabel}
      </SubmitButton>
    </form>
  );
}

export function AuthFooter({ prompt, href, label }: { prompt: string; href: string; label: string }) {
  return (
    <p className="text-muted-foreground mt-5 text-center text-[13px]">
      {prompt}{" "}
      <Link href={href} className="text-foreground font-medium underline-offset-4 hover:underline">
        {label}
      </Link>
    </p>
  );
}

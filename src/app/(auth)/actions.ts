"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { env } from "@/lib/env";
import { fail, ok, validationFailure, type ActionResult } from "@/lib/result";
import { safeNextPath } from "@/lib/safe-redirect";
import { createClient } from "@/lib/supabase/server";
import { clientAddressKey, isWithinRateLimit } from "@/server/rate-limit";

const email = z.email("Enter a valid email address.").max(320);
const password = z.string().min(8, "Use at least 8 characters.").max(72, "Use at most 72 characters.");

const signInSchema = z.object({
  email,
  password: z.string().min(1, "Enter your password.").max(72),
  next: z.string().optional(),
});
const signUpSchema = z.object({
  fullName: z.string().trim().min(1, "Enter your name.").max(120),
  email,
  password,
});

async function tooManyAttempts(scope: string): Promise<boolean> {
  return !(await isWithinRateLimit(`auth:${scope}:${await clientAddressKey()}`, 10, 300));
}

export async function signIn(_previous: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const parsed = signInSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return validationFailure(parsed.error);
  if (await tooManyAttempts("signin"))
    return fail("Too many attempts. Please wait a few minutes and try again.");

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });
  if (error) {
    return fail(
      error.code === "email_not_confirmed"
        ? "Confirm your email address first, then sign in."
        : "Incorrect email or password.",
    );
  }
  redirect(safeNextPath(parsed.data.next));
}

export async function signUp(_previous: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const parsed = signUpSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return validationFailure(parsed.error);
  if (await tooManyAttempts("signup"))
    return fail("Too many attempts. Please wait a few minutes and try again.");

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: { full_name: parsed.data.fullName },
      emailRedirectTo: new URL("/auth/callback", env().NEXT_PUBLIC_APP_URL).toString(),
    },
  });
  if (error) {
    if (error.code === "weak_password")
      return fail("Choose a stronger password.", { password: [error.message] });
    return fail("We could not create the account. Check the details and try again.");
  }
  if (data.session) redirect("/dashboard");
  // Same message whether or not the address is already registered, so accounts cannot be enumerated.
  return ok(undefined, "Check your inbox for a confirmation link to finish creating your account.");
}

export async function signOut(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

export async function requestPasswordReset(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = z.object({ email }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return validationFailure(parsed.error);
  if (await tooManyAttempts("reset"))
    return fail("Too many attempts. Please wait a few minutes and try again.");

  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: new URL("/auth/callback?next=/reset-password", env().NEXT_PUBLIC_APP_URL).toString(),
  });
  return ok(undefined, "If an account exists for that address, a reset link is on its way.");
}

export async function updatePassword(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = z.object({ password }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return validationFailure(parsed.error);

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return fail("Your reset link has expired. Request a new one.");
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error)
    return fail(
      error.code === "same_password"
        ? "Choose a password you have not used before."
        : "Could not update the password.",
    );
  redirect("/dashboard");
}

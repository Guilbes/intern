import type { Metadata } from "next";
import { signUp } from "../actions";
import { AuthFooter, AuthForm } from "../auth-form";

export const metadata: Metadata = { title: "Create account" };

export default function SignupPage() {
  return (
    <>
      <h1 className="text-lg font-semibold">Create your account</h1>
      <p className="text-muted-foreground mt-1 mb-5 text-[13px]">
        Your resume and applications stay private to you.
      </p>
      <AuthForm action={signUp} fields={["fullName", "email", "newPassword"]} submitLabel="Create account" />
      <AuthFooter prompt="Already have an account?" href="/login" label="Sign in" />
    </>
  );
}

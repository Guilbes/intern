import type { Metadata } from "next";
import { requestPasswordReset } from "../actions";
import { AuthFooter, AuthForm } from "../auth-form";

export const metadata: Metadata = { title: "Reset password" };

export default function ForgotPasswordPage() {
  return (
    <>
      <h1 className="text-lg font-semibold">Reset your password</h1>
      <p className="text-muted-foreground mt-1 mb-5 text-[13px]">
        Enter your email and we will send you a reset link.
      </p>
      <AuthForm action={requestPasswordReset} fields={["email"]} submitLabel="Send reset link" />
      <AuthFooter prompt="Remembered it?" href="/login" label="Back to sign in" />
    </>
  );
}

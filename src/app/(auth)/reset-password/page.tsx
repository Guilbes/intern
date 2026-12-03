import type { Metadata } from "next";
import { updatePassword } from "../actions";
import { AuthForm } from "../auth-form";

export const metadata: Metadata = { title: "Choose a new password" };

export default function ResetPasswordPage() {
  return (
    <>
      <h1 className="text-lg font-semibold">Choose a new password</h1>
      <p className="text-muted-foreground mt-1 mb-5 text-[13px]">You will be signed in after saving it.</p>
      <AuthForm action={updatePassword} fields={["newPassword"]} submitLabel="Save password" />
    </>
  );
}

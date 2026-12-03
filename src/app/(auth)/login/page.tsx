import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { safeNextPath } from "@/lib/safe-redirect";
import { signIn } from "../actions";
import { AuthFooter, AuthForm } from "../auth-form";

export const metadata: Metadata = { title: "Sign in" };

async function LoginForm({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const params = await searchParams;
  const next = typeof params.next === "string" ? safeNextPath(params.next) : undefined;
  const notice =
    params.error === "link"
      ? "That link is invalid or has expired. Sign in or request a new one."
      : undefined;
  return (
    <AuthForm
      action={signIn}
      fields={["email", "password"]}
      submitLabel="Sign in"
      next={next}
      notice={notice}
    />
  );
}

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <>
      <h1 className="text-lg font-semibold">Sign in</h1>
      <p className="text-muted-foreground mt-1 mb-5 text-[13px]">
        Pick up your internship research where you left it.
      </p>
      <Suspense fallback={<div className="h-52" />}>
        <LoginForm searchParams={searchParams} />
      </Suspense>
      <p className="mt-3 text-center text-[13px]">
        <Link href="/forgot-password" className="text-muted-foreground underline-offset-4 hover:underline">
          Forgot your password?
        </Link>
      </p>
      <AuthFooter prompt="New here?" href="/signup" label="Create an account" />
    </>
  );
}

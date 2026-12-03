import "server-only";
import { unstable_rethrow } from "next/navigation";
import { fail, ok, type ActionResult } from "@/lib/result";
import { requireSession, type Session } from "./auth";
import { isWithinRateLimit } from "./rate-limit";

/** An error whose message is written for the user and safe to show as-is. */
export class UserError extends Error {
  constructor(
    message: string,
    readonly status: number = 400,
  ) {
    super(message);
    this.name = "UserError";
  }
}

type Normalize<T> = [T] extends [void] ? undefined : T;

/**
 * Wraps a server action: requires a signed-in user, applies a per-user rate limit,
 * and converts failures into a result the form can display without leaking internals.
 */
export async function runAction<T>(
  name: string,
  handler: (session: Session) => Promise<T>,
  options: { limit?: number; windowSeconds?: number; success?: string } = {},
): Promise<ActionResult<Normalize<T>>> {
  const session = await requireSession();
  try {
    if (
      !(await isWithinRateLimit(
        `action:${name}:${session.user.id}`,
        options.limit ?? 60,
        options.windowSeconds ?? 60,
      ))
    ) {
      return fail("You are doing that too quickly. Please wait a moment and try again.");
    }
    return ok((await handler(session)) as Normalize<T>, options.success);
  } catch (error) {
    unstable_rethrow(error);
    if (error instanceof UserError) return fail(error.message);
    console.error(`action ${name} failed:`, error);
    return fail("Something went wrong on our side. Please try again.");
  }
}

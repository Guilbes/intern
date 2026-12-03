import "../support/env";
import { adminClient } from "../support/db";

/**
 * Sign-in and sign-up are limited per client address. Every test here comes from the same address,
 * so repeated local runs would trip the limit; clear those counters before a run. `../support/env`
 * refuses to load unless the database is the local stack.
 */
export default async function globalSetup(): Promise<void> {
  const { error } = await adminClient().from("rate_limits").delete().like("key", "auth:%");
  if (error) throw new Error(`Could not reset sign-in rate limits: ${error.message}`);
}

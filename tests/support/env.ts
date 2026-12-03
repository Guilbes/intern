import { existsSync } from "node:fs";

// Integration tests talk to the local Supabase stack described in supabase/local.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(url)) {
  // These tests create and delete users and rows. Never point them at a hosted project.
  throw new Error(
    `Database tests only run against a local Supabase stack, but NEXT_PUBLIC_SUPABASE_URL is "${url}".`,
  );
}

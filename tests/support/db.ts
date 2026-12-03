import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

export type Client = SupabaseClient<Database>;

const url = () => process.env.NEXT_PUBLIC_SUPABASE_URL as string;
const options = { auth: { persistSession: false, autoRefreshToken: false } };

/** Service-role client: bypasses RLS. Used for fixtures and cleanup only. */
export function adminClient(): Client {
  return createClient<Database>(url(), process.env.SUPABASE_SERVICE_ROLE_KEY as string, options);
}

/** A signed-out client, as an anonymous visitor would have. */
export function anonClient(): Client {
  return createClient<Database>(url(), process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY as string, options);
}

export type TestUser = { id: string; email: string; client: Client };

export async function createTestUser(label: string): Promise<TestUser> {
  const admin = adminClient();
  const email = `${label}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
  const password = "test-password-123456";
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: `Test ${label}` },
  });
  if (error || !data.user) throw new Error(`Could not create test user: ${error?.message}`);
  const client = anonClient();
  const { error: signInError } = await client.auth.signInWithPassword({ email, password });
  if (signInError) throw new Error(`Could not sign in test user: ${signInError.message}`);
  return { id: data.user.id, email, client };
}

export async function deleteTestUser(user: TestUser | undefined): Promise<void> {
  if (!user) return;
  const admin = adminClient();
  const { data: files } = await admin.storage.from("resumes").list(user.id);
  if (files?.length)
    await admin.storage.from("resumes").remove(files.map((file) => `${user.id}/${file.name}`));
  await admin.auth.admin.deleteUser(user.id);
}

/** A company with one listing, inserted with the service client. Returns their ids. */
export async function createListingFixture(
  label: string,
  overrides: Partial<Database["public"]["Tables"]["internship_listings"]["Insert"]> = {},
) {
  const admin = adminClient();
  const unique = `${label}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const { data: company, error: companyError } = await admin
    .from("companies")
    .insert({ name: `Fixture ${unique}`, normalized_name: `fixture ${unique}` })
    .select("id")
    .single();
  if (companyError) throw new Error(`Could not create company fixture: ${companyError.message}`);
  const { data: listing, error } = await admin
    .from("internship_listings")
    .insert({
      company_id: company.id,
      company_name: `Fixture ${unique}`,
      title: "IT Support Intern",
      normalized_title: "it support intern",
      category: "it_support",
      source_type: "company_ats",
      source_name: "greenhouse",
      source_url: `https://boards.greenhouse.io/${unique}/jobs/1`,
      apply_url: `https://boards.greenhouse.io/${unique}/jobs/1`,
      dedupe_key: `fixture:${unique}`,
      ...overrides,
    })
    .select("id, dedupe_key")
    .single();
  if (error) throw new Error(`Could not create listing fixture: ${error.message}`);
  return { companyId: company.id, listingId: listing.id, dedupeKey: listing.dedupe_key };
}

export async function deleteCompanyFixture(companyId: string | undefined): Promise<void> {
  if (companyId) await adminClient().from("companies").delete().eq("id", companyId);
}

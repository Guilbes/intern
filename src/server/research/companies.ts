import "server-only";
import type { AtsProvider, Row } from "@/lib/domain/enums";
import type { AppSupabaseClient } from "@/lib/supabase/server";
import { domainOf, normalizeCompanyName } from "./normalize";
import { boardUrl } from "./sources/ats";

export type CompanyRow = Row<"companies">;

/** Find a company by its careers-system identity or by name; create it when it is new. */
export async function findOrCreateCompany(
  admin: AppSupabaseClient,
  input: {
    name: string;
    websiteUrl?: string | null;
    ats?: { provider: AtsProvider; boardToken: string } | null;
    createdBy?: string | null;
  },
): Promise<CompanyRow> {
  const normalized = normalizeCompanyName(input.name);
  if (!normalized) throw new Error("Company name is empty");

  if (input.ats) {
    const { data: byAts, error } = await admin
      .from("companies")
      .select("*")
      .eq("ats_provider", input.ats.provider)
      .eq("ats_board_token", input.ats.boardToken)
      .maybeSingle();
    if (error) throw new Error(`Company lookup failed: ${error.message}`);
    if (byAts) return byAts;
  }

  const { data: byName, error: nameError } = await admin
    .from("companies")
    .select("*")
    .eq("normalized_name", normalized)
    .maybeSingle();
  if (nameError) throw new Error(`Company lookup failed: ${nameError.message}`);
  if (byName) {
    // Learn the careers system of a company first seen on a job board.
    if (input.ats && !byName.ats_provider) {
      const { data: updated, error } = await admin
        .from("companies")
        .update({
          ats_provider: input.ats.provider,
          ats_board_token: input.ats.boardToken,
          careers_url: byName.careers_url ?? boardUrl(input.ats.provider, input.ats.boardToken),
        })
        .eq("id", byName.id)
        .select("*")
        .single();
      if (!error && updated) return updated;
    }
    return byName;
  }

  const { data: created, error: insertError } = await admin
    .from("companies")
    .insert({
      name: input.name.trim().slice(0, 200),
      normalized_name: normalized,
      website_url: input.websiteUrl ?? null,
      website_domain: domainOf(input.websiteUrl),
      careers_url: input.ats ? boardUrl(input.ats.provider, input.ats.boardToken) : null,
      ats_provider: input.ats?.provider ?? null,
      ats_board_token: input.ats?.boardToken ?? null,
      created_by: input.createdBy ?? null,
    })
    .select("*")
    .single();
  if (insertError) {
    // Another worker may have created it between the lookup and the insert.
    if (insertError.code === "23505") {
      const { data: raced } = await admin
        .from("companies")
        .select("*")
        .eq("normalized_name", normalized)
        .maybeSingle();
      if (raced) return raced;
    }
    throw new Error(`Could not create company: ${insertError.message}`);
  }
  return created;
}

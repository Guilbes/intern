import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  adminClient,
  anonClient,
  createListingFixture,
  createTestUser,
  deleteCompanyFixture,
  deleteTestUser,
  type TestUser,
} from "../support/db";

const pdf = readFileSync("tests/fixtures/resume-sample.pdf");

let alice: TestUser;
let bob: TestUser;
let fixture: Awaited<ReturnType<typeof createListingFixture>>;
const ids: Record<string, string> = {};

beforeAll(async () => {
  [alice, bob] = await Promise.all([createTestUser("alice"), createTestUser("bob")]);
  fixture = await createListingFixture("security");
  const admin = adminClient();

  // Everything below belongs to Alice and is created as Alice, through the same policies the app uses.
  const resume = await alice.client.from("resumes").insert({ user_id: alice.id }).select("id").single();
  expect(resume.error).toBeNull();
  const storagePath = `${alice.id}/11111111-1111-4111-8111-111111111111.pdf`;
  const upload = await alice.client.storage
    .from("resumes")
    .upload(storagePath, pdf, { contentType: "application/pdf" });
  expect(upload.error).toBeNull();
  const version = await alice.client
    .from("resume_versions")
    .insert({
      resume_id: resume.data!.id,
      user_id: alice.id,
      label: "Private",
      storage_path: storagePath,
      original_filename: "resume.pdf",
      mime_type: "application/pdf",
      file_size: pdf.length,
      sha256: "a".repeat(64),
      is_primary: true,
      parse_status: "parsed",
      raw_text: "secret resume text",
    })
    .select("id")
    .single();
  expect(version.error).toBeNull();
  ids.version = version.data!.id;
  ids.storagePath = storagePath;

  const application = await alice.client
    .from("applications")
    .insert({
      user_id: alice.id,
      listing_id: fixture.listingId,
      company_name: "Fixture",
      title: "IT Support Intern",
      notes: "private note",
    })
    .select("id")
    .single();
  expect(application.error).toBeNull();
  ids.application = application.data!.id;
  const goal = await alice.client
    .from("learning_goals")
    .insert({ user_id: alice.id, title: "Learn DNS" })
    .select("id")
    .single();
  expect(goal.error).toBeNull();
  ids.goal = goal.data!.id;
  expect(
    (
      await alice.client
        .from("resume_skills")
        .insert({
          resume_version_id: ids.version,
          user_id: alice.id,
          name: "Python",
          normalized_name: "python",
          kind: "programming_language",
        })
    ).error,
  ).toBeNull();
  expect(
    (
      await alice.client
        .from("assistant_messages")
        .insert({ user_id: alice.id, role: "user", content: "private question" })
    ).error,
  ).toBeNull();
  expect(
    (
      await alice.client
        .from("dismissed_listings")
        .insert({ user_id: alice.id, listing_id: fixture.listingId })
    ).error,
  ).toBeNull();
  expect(
    (await alice.client.from("user_certifications").insert({ user_id: alice.id, name: "CompTIA A+" })).error,
  ).toBeNull();
  expect(
    (
      await alice.client
        .from("resume_matches")
        .insert({
          user_id: alice.id,
          listing_id: fixture.listingId,
          resume_version_id: ids.version,
          score: 80,
          result: {},
        })
    ).error,
  ).toBeNull();

  // Server-created rows for Alice.
  const notification = await admin
    .from("notifications")
    .insert({ user_id: alice.id, type: "weekly_report", title: "Private notification", dedupe_key: "t1" })
    .select("id")
    .single();
  ids.notification = notification.data!.id;
  await admin
    .from("weekly_reports")
    .insert({ user_id: alice.id, week_start: "2026-11-30", report: { private: true } });
  const run = await admin
    .from("research_runs")
    .insert({ user_id: alice.id, trigger: "manual" })
    .select("id")
    .single();
  ids.run = run.data!.id;
  await admin.from("research_run_events").insert({ run_id: ids.run, message: "private run event" });
  await admin.from("jobs").insert({ run_id: ids.run, user_id: alice.id, type: "finalize", stage: 4 });
});

afterAll(async () => {
  await adminClient()
    .from("jobs")
    .delete()
    .eq("run_id", ids.run ?? "00000000-0000-0000-0000-000000000000");
  await deleteCompanyFixture(fixture?.companyId);
  await Promise.all([deleteTestUser(alice), deleteTestUser(bob)]);
});

const PRIVATE_TABLES = [
  "profiles",
  "resumes",
  "resume_versions",
  "resume_skills",
  "resume_matches",
  "applications",
  "application_events",
  "learning_goals",
  "user_certifications",
  "notifications",
  "weekly_reports",
  "assistant_messages",
  "dismissed_listings",
] as const;

describe("a user cannot read another user's private data", () => {
  it.each(PRIVATE_TABLES)("%s: Alice sees her rows, Bob sees none of them", async (name) => {
    // Every table is queried the same way; the cast only satisfies the per-table column types.
    const table = name as "applications";
    const column = (name === "profiles" ? "id" : "user_id") as "user_id";
    const own = await alice.client.from(table).select("*").eq(column, alice.id);
    expect(own.error).toBeNull();
    expect(own.data!.length).toBeGreaterThan(0);

    const other = await bob.client.from(table).select("*").eq(column, alice.id);
    expect(other.data ?? []).toEqual([]);
    const all = await bob.client.from(table).select("*");
    expect((all.data ?? []).every((row) => (row as Record<string, unknown>)[column] === bob.id)).toBe(true);
  });

  it("Bob cannot see Alice's research run or its events, but both see shared weekly runs", async () => {
    expect((await bob.client.from("research_runs").select("id").eq("id", ids.run!)).data).toEqual([]);
    expect((await bob.client.from("research_run_events").select("id").eq("run_id", ids.run!)).data).toEqual(
      [],
    );
    expect((await alice.client.from("research_runs").select("id").eq("id", ids.run!)).data).toHaveLength(1);
    expect(
      (await alice.client.from("research_run_events").select("id").eq("run_id", ids.run!)).data,
    ).toHaveLength(1);
  });

  it("signed-out visitors can read nothing at all", async () => {
    const anon = anonClient();
    for (const table of [
      ...PRIVATE_TABLES,
      "internship_listings",
      "companies",
      "skills",
      "hiring_evidence",
    ] as const) {
      const result = await anon.from(table).select("*").limit(1);
      expect(result.data ?? [], table).toEqual([]);
    }
  });
});

describe("a user cannot change another user's data", () => {
  it("updates and deletes aimed at Alice's rows affect nothing", async () => {
    const update = await bob.client
      .from("applications")
      .update({ notes: "tampered" })
      .eq("id", ids.application!)
      .select("id");
    expect(update.data ?? []).toEqual([]);
    const remove = await bob.client.from("learning_goals").delete().eq("id", ids.goal!).select("id");
    expect(remove.data ?? []).toEqual([]);
    const profile = await bob.client
      .from("profiles")
      .update({ full_name: "Hacked" })
      .eq("id", alice.id)
      .select("id");
    expect(profile.data ?? []).toEqual([]);

    const admin = adminClient();
    expect(
      (await admin.from("applications").select("notes").eq("id", ids.application!).single()).data?.notes,
    ).toBe("private note");
    expect((await admin.from("learning_goals").select("id").eq("id", ids.goal!)).data).toHaveLength(1);
    expect(
      (await admin.from("profiles").select("full_name").eq("id", alice.id).single()).data?.full_name,
    ).toBe("Test alice");
  });

  it("rows cannot be inserted on behalf of someone else", async () => {
    const application = await bob.client
      .from("applications")
      .insert({ user_id: alice.id, company_name: "X", title: "Y" });
    expect(application.error).not.toBeNull();
    const goal = await bob.client.from("learning_goals").insert({ user_id: alice.id, title: "Planted" });
    expect(goal.error).not.toBeNull();
    const skill = await bob.client
      .from("resume_skills")
      .insert({
        resume_version_id: ids.version!,
        user_id: bob.id,
        name: "Planted",
        normalized_name: "planted",
        kind: "tool",
      });
    expect(skill.error).not.toBeNull();
  });

  it("another user's resume version cannot be made primary", async () => {
    const result = await bob.client.rpc("set_primary_resume_version", { p_version_id: ids.version! });
    expect(result.error).not.toBeNull();
  });

  it("notifications can be marked read by their owner, but not rewritten or created", async () => {
    const read = await alice.client
      .from("notifications")
      .update({ read_at: new Date().toISOString() })
      .eq("id", ids.notification!)
      .select("id");
    expect(read.error).toBeNull();
    expect(read.data).toHaveLength(1);
    expect(
      (await alice.client.from("notifications").update({ title: "Changed" }).eq("id", ids.notification!))
        .error,
    ).not.toBeNull();
    expect(
      (
        await alice.client
          .from("notifications")
          .insert({ user_id: alice.id, type: "deadline", title: "Forged", dedupe_key: "forged" })
      ).error,
    ).not.toBeNull();
    expect(
      (
        await bob.client
          .from("notifications")
          .update({ read_at: null })
          .eq("id", ids.notification!)
          .select("id")
      ).data ?? [],
    ).toEqual([]);
  });
});

describe("shared research data is read-only for users", () => {
  it("signed-in users can read listings but cannot write research tables", async () => {
    expect(
      (await bob.client.from("internship_listings").select("id").eq("id", fixture.listingId)).data,
    ).toHaveLength(1);
    expect(
      (
        await bob.client
          .from("internship_listings")
          .update({ verification_score: 100 })
          .eq("id", fixture.listingId)
      ).error,
    ).not.toBeNull();
    expect(
      (await bob.client.from("internship_listings").delete().eq("id", fixture.listingId)).error,
    ).not.toBeNull();
    expect(
      (
        await bob.client
          .from("hiring_evidence")
          .insert({
            company_id: fixture.companyId,
            evidence_type: "hiring_update",
            source_name: "fake",
            source_url: "https://example.com/fake",
            demonstrates: "fabricated",
            confidence: "high",
            classification_method: "system",
          })
      ).error,
    ).not.toBeNull();
    expect(
      (
        await bob.client
          .from("verification_checks")
          .insert({
            listing_id: fixture.listingId,
            link_status: "working",
            application_status: "open",
            score: 100,
            score_breakdown: {},
            tier: "verified_recent_hire",
          })
      ).error,
    ).not.toBeNull();
    expect(
      (await bob.client.from("skills").insert({ slug: "planted", name: "Planted", category: "programming" }))
        .error,
    ).not.toBeNull();
    expect(
      (
        await bob.client
          .from("weekly_reports")
          .insert({ user_id: bob.id, week_start: "2026-11-30", report: {} })
      ).error,
    ).not.toBeNull();
  });

  it("the job queue, rate limits and server-only functions are unreachable", async () => {
    expect((await bob.client.from("jobs").select("id").limit(1)).error).not.toBeNull();
    expect((await bob.client.from("rate_limits").select("key").limit(1)).error).not.toBeNull();
    expect((await bob.client.rpc("claim_next_job", { p_lock_timeout_seconds: 600 })).error).not.toBeNull();
    expect(
      (await bob.client.rpc("check_rate_limit", { p_key: "x", p_limit: 1, p_window_seconds: 60 })).error,
    ).not.toBeNull();
  });

  it("the same posting cannot be stored twice", async () => {
    const duplicate = await adminClient().from("internship_listings").insert({
      company_id: fixture.companyId,
      company_name: "Fixture",
      title: "IT Support Intern",
      normalized_title: "it support intern",
      category: "it_support",
      source_type: "job_board",
      source_name: "indeed",
      source_url: "https://example.com/a",
      apply_url: "https://example.com/a",
      dedupe_key: fixture.dedupeKey,
    });
    expect(duplicate.error?.code).toBe("23505");
  });
});

describe("uploaded resume files are private", () => {
  it("only the owner can download or sign a link for the file", async () => {
    const own = await alice.client.storage.from("resumes").download(ids.storagePath!);
    expect(own.error).toBeNull();
    expect((await own.data!.arrayBuffer()).byteLength).toBe(pdf.length);

    expect((await bob.client.storage.from("resumes").download(ids.storagePath!)).error).not.toBeNull();
    expect(
      (await bob.client.storage.from("resumes").createSignedUrl(ids.storagePath!, 60)).error,
    ).not.toBeNull();
    expect((await anonClient().storage.from("resumes").download(ids.storagePath!)).error).not.toBeNull();
    expect((await bob.client.storage.from("resumes").list(alice.id)).data ?? []).toEqual([]);
  });

  it("the bucket is not public", async () => {
    const response = await fetch(
      `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/resumes/${ids.storagePath}`,
    );
    expect(response.ok).toBe(false);
  });

  it("files cannot be written into someone else's folder, deleted by others, or overwritten", async () => {
    expect(
      (
        await bob.client.storage
          .from("resumes")
          .upload(`${alice.id}/planted.pdf`, pdf, { contentType: "application/pdf" })
      ).error,
    ).not.toBeNull();
    await bob.client.storage.from("resumes").remove([ids.storagePath!]);
    expect((await alice.client.storage.from("resumes").download(ids.storagePath!)).error).toBeNull();
    // Even the owner cannot replace an uploaded file: originals are immutable.
    expect(
      (
        await alice.client.storage
          .from("resumes")
          .upload(ids.storagePath!, pdf, { contentType: "application/pdf", upsert: true })
      ).error,
    ).not.toBeNull();
  });

  it("the bucket rejects other file types and oversized files", async () => {
    expect(
      (
        await alice.client.storage
          .from("resumes")
          .upload(`${alice.id}/script.html`, "<script>alert(1)</script>", { contentType: "text/html" })
      ).error,
    ).not.toBeNull();
    const tooBig = new Uint8Array(5 * 1024 * 1024 + 10);
    expect(
      (
        await alice.client.storage
          .from("resumes")
          .upload(`${alice.id}/big.pdf`, tooBig, { contentType: "application/pdf" })
      ).error,
    ).not.toBeNull();
  });
});

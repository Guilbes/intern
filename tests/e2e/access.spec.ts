import { expect, test } from "@playwright/test";
import "../support/env";
import { adminClient } from "../support/db";
import { PASSWORD, signUp, uniqueEmail } from "./helpers";

/** Private data must be unreachable to signed-out visitors and to other signed-in users. */

test("signed-out visitors are sent to sign in and private APIs refuse them", async ({ page, request }) => {
  for (const path of [
    "/dashboard",
    "/resumes",
    "/applications",
    "/assistant",
    "/settings",
    "/reports",
    "/notifications",
  ]) {
    await page.goto(path);
    await page.waitForURL(/\/login/);
  }
  expect((await request.post("/api/assistant", { data: { preset: "apply_first" } })).status()).toBe(401);
  expect(
    (
      await request.post("/api/ai/draft", {
        data: { applicationId: "00000000-0000-4000-8000-000000000000", kind: "cover_letter" },
      })
    ).status(),
  ).toBe(401);
  expect((await request.post("/api/research/runs", { data: {} })).status()).toBe(401);
  expect((await request.post("/api/resumes", { multipart: { label: "x" } })).status()).toBe(401);
  expect(
    (
      await request.get("/api/resumes/00000000-0000-4000-8000-000000000000/file", { maxRedirects: 0 })
    ).status(),
  ).toBe(401);
  // Scheduled endpoints require the shared secret.
  for (const path of ["/api/cron/daily", "/api/cron/weekly-research", "/api/cron/process-jobs"]) {
    expect((await request.get(path)).status()).toBe(401);
    expect(
      (await request.get(path, { headers: { Authorization: "Bearer wrong-secret-value" } })).status(),
    ).toBe(401);
  }
});

test("one user cannot open another user's application, resume, report or file", async ({ browser }) => {
  const ownerEmail = uniqueEmail("owner");
  const owner = await browser.newContext();
  const ownerPage = await owner.newPage();
  await signUp(ownerPage, ownerEmail, "Owner User");

  await ownerPage.goto("/resumes");
  await ownerPage.setInputFiles("#resume-file", "tests/fixtures/resume-sample.pdf");
  await ownerPage.getByRole("button", { name: "Upload" }).click();
  await ownerPage.waitForURL(/\/resumes\/[0-9a-f-]{36}$/, { timeout: 60_000 });
  const resumePath = new URL(ownerPage.url()).pathname;
  const versionId = resumePath.split("/").pop()!;

  await ownerPage.goto("/applications");
  await ownerPage.getByRole("button", { name: "Add application" }).click();
  const dialog = ownerPage.getByRole("dialog");
  await dialog.getByLabel("Company").fill("Private Co");
  await dialog.getByLabel("Internship title").fill("Secret Intern");
  await dialog.getByRole("button", { name: "Add application" }).click();
  await ownerPage.waitForURL(/\/applications\/[0-9a-f-]{36}$/);
  const applicationPath = new URL(ownerPage.url()).pathname;
  const applicationId = applicationPath.split("/").pop()!;

  await ownerPage.goto("/reports");
  await ownerPage.getByRole("button", { name: /Generate this week's report/ }).click();
  await ownerPage.waitForURL(/\/reports\/[0-9a-f-]{36}$/);
  const reportPath = new URL(ownerPage.url()).pathname;

  // The owner can download their own file through a short-lived signed link.
  const ownFile = await owner.request.get(`/api/resumes/${versionId}/file`, { maxRedirects: 0 });
  expect(ownFile.status()).toBe(303);
  const signedUrl = ownFile.headers()["location"] ?? "";
  expect(signedUrl).toContain("/storage/v1/object/sign/resumes/");

  const other = await browser.newContext();
  const otherPage = await other.newPage();
  await signUp(otherPage, uniqueEmail("other"), "Other User");
  for (const path of [applicationPath, resumePath, reportPath]) {
    // Pages stream, so the status line is sent before the lookup finishes; what matters is that the
    // not-found screen is all that is ever rendered.
    await otherPage.goto(path);
    await expect(otherPage.getByText("Page not found"), path).toBeVisible();
    await expect(otherPage.getByText(/Secret Intern|Private Co/)).toHaveCount(0);
  }
  expect((await other.request.get(`/api/resumes/${versionId}/file`, { maxRedirects: 0 })).status()).toBe(404);
  const draft = await other.request.post("/api/ai/draft", { data: { applicationId, kind: "cover_letter" } });
  expect([404, 503]).toContain(draft.status());
  expect(await draft.text()).not.toContain("Secret Intern");
  // Lists only ever contain the signed-in user's own rows.
  await otherPage.goto("/applications");
  await expect(otherPage.getByText("No applications tracked yet")).toBeVisible();
  await otherPage.goto("/resumes");
  await expect(otherPage.getByText("resume-sample")).toHaveCount(0);

  // A signed-out visitor cannot fetch the stored object directly from storage either.
  const storagePath = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/resumes/`;
  const { data: files } = await adminClient()
    .storage.from("resumes")
    .list(await userIdOf(ownerEmail));
  expect(files?.length).toBeGreaterThan(0);
  const direct = await other.request.get(`${storagePath}${await userIdOf(ownerEmail)}/${files![0]!.name}`, {
    headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY! },
  });
  expect(direct.status()).toBeGreaterThanOrEqual(400);

  await owner.close();
  await other.close();
  for (const email of [ownerEmail]) await adminClient().auth.admin.deleteUser(await userIdOf(email));
});

test("sign out, wrong password, then sign back in", async ({ page }) => {
  const email = uniqueEmail("auth");
  await signUp(page, email);
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await page.waitForURL(/\/login/);

  await page.goto("/dashboard");
  await page.waitForURL(/\/login/);
  await page.getByRole("textbox", { name: "Email" }).fill(email);
  await page.getByLabel("Password").fill("definitely-the-wrong-password");
  await page.getByRole("button", { name: /sign in/i }).click();
  await expect(page.getByText("Incorrect email or password.")).toBeVisible();

  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: /sign in/i }).click();
  await page.waitForURL("**/dashboard");
  await adminClient().auth.admin.deleteUser(await userIdOf(email));
});

const userIds = new Map<string, string>();
async function userIdOf(email: string): Promise<string> {
  const known = userIds.get(email);
  if (known) return known;
  const { data } = await adminClient().auth.admin.listUsers({ perPage: 1000 });
  const id = data.users.find((user) => user.email === email)?.id;
  if (!id) throw new Error(`No user ${email}`);
  userIds.set(email, id);
  return id;
}

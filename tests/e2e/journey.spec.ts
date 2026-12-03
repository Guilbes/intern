import { expect, test } from "@playwright/test";
import "../support/env";
import { adminClient, createListingFixture, deleteCompanyFixture } from "../support/db";
import { PASSWORD, signUp, trackErrors, uniqueEmail } from "./helpers";

/**
 * One student's path through the whole app against the real local database: resume upload, a verified
 * listing with a match, the tracker, the assistant, a weekly report, notifications, settings and
 * finally account deletion.
 */
test.describe.configure({ mode: "serial" });

let fixture: { companyId: string; listingId: string };
const email = uniqueEmail("journey");

test.beforeAll(async () => {
  fixture = await createListingFixture("journey", {
    title: "IT Support Intern (E2E)",
    description: "Support employees with Windows, Active Directory and ticketing. Students welcome.",
    location: "Remote",
    arrangement: "remote",
    status: "active",
    verification_score: 82,
    verification_tier: "verified_active_posting",
    requirements: { requiredSkills: ["active-directory", "windows"], preferredSkills: ["powershell"] },
  });
});

test.afterAll(async () => {
  await deleteCompanyFixture(fixture?.companyId);
});

test("sign up, upload a resume and see a real match for a stored listing", async ({ page }) => {
  const errors = trackErrors(page);
  await signUp(page, email);

  await page.goto("/resumes");
  await page.setInputFiles("#resume-file", "tests/fixtures/resume-sample.pdf");
  await page.getByLabel("Version name (optional)").fill("E2E resume");
  await page.getByRole("button", { name: "Upload" }).click();
  await page.waitForURL(/\/resumes\/[0-9a-f-]{36}$/, { timeout: 60_000 });
  await expect(page.getByRole("heading", { name: "Completeness" })).toBeVisible();

  await page.goto(`/internships/${fixture.listingId}`);
  await expect(page.getByRole("heading", { name: "IT Support Intern (E2E)" })).toBeVisible();
  await expect(page.getByText("Verified active job posting").first()).toBeVisible();
  // The match was computed from the uploaded resume; the page must show a numeric score, not a placeholder.
  await expect(page.getByText(/You have all 2 required skills/)).toBeVisible();

  await page.getByRole("button", { name: "Save to tracker" }).click();
  await expect(page.getByRole("link", { name: "In your tracker" })).toBeVisible();
  await page.goto("/applications");
  await expect(page.getByRole("link", { name: "IT Support Intern (E2E)" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("assistant answers built-in questions from stored data and keeps the conversation", async ({ page }) => {
  const errors = trackErrors(page);
  await signInAgain(page);
  await page.goto(`/assistant?listing=${fixture.listingId}`);
  await expect(page.getByText("Asking about")).toBeVisible();
  await page.getByRole("button", { name: "Why did I receive this match score?" }).click();
  const log = page.getByRole("log");
  await expect(log).toContainText("How the score was calculated");
  await expect(log).toContainText("It is not a prediction that you will be hired");
  await expect(log).toContainText("Answered directly from your stored data");

  await page.getByRole("button", { name: "Which companies have the strongest hiring evidence?" }).click();
  await expect(log).toContainText(/evidence is unavailable|Companies with the most/);

  await page.reload();
  await expect(page.getByRole("log")).toContainText("How the score was calculated");
  // Without an AI key the free-form box is replaced by an explanation, not a dead input.
  await expect(page.getByText("Free-form questions are unavailable")).toBeVisible();

  await page.getByRole("button", { name: "Clear conversation" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Clear conversation" }).click();
  await expect(page.getByRole("log")).toContainText("Ask about your matches");
  expect(errors).toEqual([]);
});

test("weekly report can be generated on demand and lists the stored listing", async ({ page }) => {
  const errors = trackErrors(page);
  await signInAgain(page);
  await page.goto("/reports");
  await page.getByRole("button", { name: /Generate this week's report|Refresh this week's report/ }).click();
  await page.waitForURL(/\/reports\/[0-9a-f-]{36}$/);
  for (const heading of [
    "New internships discovered",
    "Best verified opportunities",
    "Best resume matches",
    "Companies with strong hiring evidence",
    "Most requested skills",
    "Skills to learn next",
    "Applications recommended for this week",
  ]) {
    await expect(page.getByRole("heading", { name: heading })).toBeVisible();
  }
  await expect(page.getByRole("link", { name: "IT Support Intern (E2E)" }).first()).toBeVisible();
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "Your Weekly Opportunities" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("notifications can be read and deleted", async ({ page }) => {
  const errors = trackErrors(page);
  await signInAgain(page);
  const admin = adminClient();
  const { data: users } = await admin.auth.admin.listUsers({ perPage: 1000 });
  const userId = users.users.find((user) => user.email === email)?.id;
  expect(userId).toBeTruthy();
  const { error } = await admin
    .from("notifications")
    .insert({
      user_id: userId!,
      type: "deadline",
      title: "E2E deadline reminder",
      body: "Apply by Friday.",
      link: "/applications",
      dedupe_key: `e2e-${Date.now()}`,
    });
  expect(error).toBeNull();

  await page.goto("/notifications?filter=unread");
  await expect(page.getByText("E2E deadline reminder")).toBeVisible();
  await expect(page.getByRole("link", { name: /Notifications, \d+ unread/ })).toBeVisible();
  await page.getByRole("button", { name: 'Mark "E2E deadline reminder" as read' }).click();
  await expect(page.getByText("E2E deadline reminder")).toBeHidden();
  await page.goto("/notifications");
  await page.getByRole("button", { name: 'Delete "E2E deadline reminder"' }).click();
  await expect(page.getByText("E2E deadline reminder")).toBeHidden();
  expect(errors).toEqual([]);
});

test("settings save, reject an unreadable company board, and delete the account", async ({ page }) => {
  const errors = trackErrors(page);
  await signInAgain(page);
  await page.goto("/settings");
  await page.getByLabel("School").fill("State University");
  await page.getByLabel("Degree level").selectOption("bachelor");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByText("Profile saved.")).toBeVisible();

  await page.getByLabel("Strong match threshold").fill("65");
  await page.getByRole("button", { name: "Save preferences" }).click();
  await expect(page.getByText("Preferences saved.")).toBeVisible();

  await page.getByLabel("Application deadlines").uncheck();
  await page.getByRole("button", { name: "Save notification settings" }).click();
  await expect(page.getByText("Notification settings saved.")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("School")).toHaveValue("State University");
  await expect(page.getByLabel("Strong match threshold")).toHaveValue("65");
  await expect(page.getByLabel("Application deadlines")).not.toBeChecked();

  await page.getByLabel("Company job board address").fill("https://www.example.com/careers");
  await page.getByRole("button", { name: "Follow company" }).click();
  await expect(page.getByText("That is not a job board this app can read.")).toBeVisible();

  await page.getByRole("button", { name: "Delete my account" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: "Permanently delete account" })).toBeDisabled();
  await dialog.getByLabel("Type DELETE to confirm").fill("DELETE");
  await dialog.getByRole("button", { name: "Permanently delete account" }).click();
  await page.waitForURL("**/login");
  await expect(page.getByRole("button", { name: /sign in/i })).toBeVisible();

  await page.getByRole("textbox", { name: "Email" }).fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: /sign in/i }).click();
  await expect(page.getByRole("alert").filter({ hasText: /incorrect|invalid/i })).toBeVisible();
  // The only tolerated console error is the browser reporting the failed sign-in response.
  expect(errors.filter((message) => !/401|400|Failed to load resource/.test(message))).toEqual([]);
});

async function signInAgain(page: import("@playwright/test").Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: /sign in/i }).click();
  await page.waitForURL("**/dashboard");
}

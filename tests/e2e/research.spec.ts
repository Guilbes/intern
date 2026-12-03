import { expect, test } from "@playwright/test";
import "../support/env";
import { adminClient } from "../support/db";
import { signUp, trackErrors, uniqueEmail } from "./helpers";

/**
 * Starts a real research run from the button and waits for the queue to finish it. No web-search key
 * is configured in the test environment, so the run must say plainly that job boards and outside
 * evidence were not searched instead of reporting made-up results.
 */
test("manual research run starts, reports progress honestly and finishes", async ({ page }) => {
  test.setTimeout(180_000);
  const errors = trackErrors(page);
  const email = uniqueEmail("research");
  await signUp(page, email);

  await page.goto("/research");
  await expect(page.getByText("Handshake requires a student login")).toBeVisible();
  await expect(page.getByText("Not supported").first()).toBeVisible();

  await page.getByRole("button", { name: "Start research now" }).click();
  await expect(page.getByText(/Research finished: \d+ new listings/)).toBeVisible({ timeout: 150_000 });
  await expect(page.getByText(/No web search key is configured/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Start research now" })).toBeEnabled();

  // The run is recorded for this user and every job in it completed.
  const admin = adminClient();
  const { data: users } = await admin.auth.admin.listUsers({ perPage: 1000 });
  const userId = users.users.find((user) => user.email === email)!.id;
  const { data: runs } = await admin
    .from("research_runs")
    .select("id, status, trigger")
    .eq("user_id", userId);
  expect(runs).toHaveLength(1);
  expect(runs![0]).toMatchObject({ trigger: "manual" });
  expect(["succeeded", "partial"]).toContain(runs![0]!.status);
  const { data: jobs } = await admin.from("jobs").select("status").eq("run_id", runs![0]!.id);
  expect(jobs!.length).toBeGreaterThan(0);
  expect(jobs!.every((job) => job.status === "succeeded")).toBe(true);

  await admin.auth.admin.deleteUser(userId);
  expect(errors).toEqual([]);
});

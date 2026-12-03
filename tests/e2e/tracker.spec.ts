import { expect, test } from "@playwright/test";
import { signUp, trackErrors, uniqueEmail } from "./helpers";

test("application tracker: add, change status, schedule an interview, calendar, history, delete", async ({
  page,
}) => {
  const errors = trackErrors(page);
  await signUp(page, uniqueEmail("tracker"));

  await page.goto("/applications");
  await expect(page.getByText("No applications tracked yet")).toBeVisible();

  await page.getByRole("button", { name: "Add application" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Company").fill("Northwind Health");
  await dialog.getByLabel("Internship title").fill("IT Support Intern");
  await dialog.getByLabel("Application link").fill("https://careers.example.com/jobs/123");
  await dialog.getByLabel("Application deadline").fill("2027-01-15");
  await dialog.getByLabel("Notes").fill("Found at the campus career fair.");
  await dialog.getByRole("button", { name: "Add application" }).click();

  await page.waitForURL(/\/applications\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name: "IT Support Intern" })).toBeVisible();
  await expect(page.getByText("Added to tracker as")).toBeVisible();
  await expect(page.getByText("You added this application manually")).toBeVisible();
  // No OpenAI key is configured in the test environment, and the panel must say so rather than show dead buttons.
  await expect(
    page.getByText(/AI drafting is unavailable|Upload a resume in the Resume Center first/),
  ).toBeVisible();

  await page.getByLabel("Status of IT Support Intern at Northwind Health").selectOption("applied");
  await expect(page.getByText("Status changed from")).toBeVisible();
  await expect(page.getByLabel("Date applied")).not.toHaveValue("");

  await page.getByRole("button", { name: "Add event" }).click();
  const eventDialog = page.getByRole("dialog");
  await eventDialog.getByLabel("Date and time").fill("2027-01-20T14:30");
  await eventDialog.getByLabel("Title").fill("Phone screen with IT manager");
  await eventDialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(
    page.getByRole("listitem").filter({ hasText: "Phone screen with IT manager" }).first(),
  ).toBeVisible();

  await page.getByLabel("Contact name").fill("Sam Lee");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Application saved.")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Contact name")).toHaveValue("Sam Lee");

  await page.goto("/applications");
  await expect(page.getByRole("link", { name: "IT Support Intern" })).toBeVisible();
  await expect(page.getByText("Phone screen with IT manager")).toBeVisible();
  await page.goto("/applications?status=rejected");
  await expect(page.getByText("No applications have this status.")).toBeVisible();

  await page.goto("/applications?view=calendar&month=2027-01");
  await expect(page.getByRole("heading", { name: "January 2027", exact: true })).toBeVisible();
  const agenda = page.getByRole("list", { name: "Agenda" });
  await expect(agenda).toContainText("Deadline");
  await expect(agenda).toContainText("Interview");
  await page.getByRole("link", { name: "Next month" }).click();
  await expect(page.getByRole("heading", { name: "February 2027", exact: true })).toBeVisible();
  await expect(page.getByText("Nothing is scheduled this month.")).toBeVisible();

  await page.goto("/applications?view=history");
  await expect(page.getByText("Phone screen with IT manager")).toBeVisible();
  await expect(
    page.getByRole("link", { name: "IT Support Intern at Northwind Health" }).first(),
  ).toBeVisible();

  await page.getByRole("link", { name: "IT Support Intern at Northwind Health" }).first().click();
  await page.waitForURL(/\/applications\/[0-9a-f-]{36}$/);
  await page.getByRole("button", { name: "Delete application" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete application" }).click();
  await page.waitForURL(/\/applications$/);
  await expect(page.getByText("No applications tracked yet")).toBeVisible();

  expect(errors).toEqual([]);
});

import { expect, test } from "@playwright/test";

test("the home screen asks one question", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Where to?" })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "City or address" })).toBeVisible();
});

test("search a destination, open a place, add it to a plan and get a route", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("combobox", { name: "City or address" }).fill("sia");
  await page.getByRole("option", { name: /Siargao/ }).click();

  await expect(page).toHaveURL(/\/siargao$/);
  await expect(page.getByRole("heading", { level: 1, name: "Siargao" })).toBeVisible();

  await page.getByRole("link", { name: "Cafés" }).click();
  await expect(page).toHaveURL(/category=cafe/);
  await page.getByRole("link", { name: /Bahay Kape/ }).click();

  await expect(page.getByRole("heading", { level: 1, name: "Bahay Kape" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Navigate" })).toHaveAttribute("href", /google\.com\/maps\/dir\/\?api=1&destination=/);

  await page.getByRole("button", { name: "Add to plan" }).click();
  await expect(page.getByRole("status").getByText("Added to Siargao trip")).toBeVisible();
  await page.getByRole("link", { name: "In your plan" }).click();

  await expect(page.getByLabel("Plan name")).toHaveValue("Siargao trip");
  await expect(page.getByRole("link", { name: "Bahay Kape" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Navigate in Google Maps" })).toHaveAttribute("href", /google\.com\/maps/);
});

test("plans survive a reload (guest session in this browser)", async ({ page }) => {
  await page.goto("/siargao");
  await page.getByRole("button", { name: /Add Cloud 9 Boardwalk to your plan/ }).click();
  await page.reload();
  await expect(page.getByRole("button", { name: /Remove Cloud 9 Boardwalk from Siargao trip/ })).toBeVisible();
  await page.goto("/plans");
  await expect(page.getByRole("link", { name: /Siargao trip/ })).toContainText("1 stop");
});

test("places waiting for review are never shown", async ({ page }) => {
  await page.goto("/siargao/secret-beach-unverified");
  await expect(page.getByRole("heading", { name: "We couldn’t find that place" })).toBeVisible();
  await page.goto("/siargao");
  await expect(page.getByText("Secret Beach")).toHaveCount(0);
});

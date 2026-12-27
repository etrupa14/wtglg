import { expect, test } from "@playwright/test";

test("the home screen asks one question, with what you're after", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Where to?" })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Around where?" })).toBeVisible();
  const intents = page.getByRole("list", { name: "What are you after?" });
  for (const label of ["Eat", "Coffee", "Date", "Gig", "Play", "Shop"]) await expect(intents.getByRole("button", { name: label })).toBeVisible();
  // Intents come first, then the area box.
  const [intentsBox, searchBox] = await Promise.all([intents.boundingBox(), page.getByRole("combobox", { name: "Around where?" }).boundingBox()]);
  expect(intentsBox!.y).toBeLessThan(searchBox!.y);
  await expect(page.getByPlaceholder("City or neighbourhood")).toBeVisible();
});

test("results say where they are from, and change takes you home with the intent kept", async ({ page }) => {
  await page.goto("/near?intent=coffee&from=siargao");
  await expect(page.getByText("Around Siargao")).toBeVisible();
  await page.getByRole("link", { name: /^change/ }).click();
  await expect(page).toHaveURL(/\/\?intent=coffee/);
  await expect(page.getByRole("button", { name: "Coffee" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("combobox", { name: "Around where?" }).fill("sia");
  await page.getByRole("option", { name: /Siargao/ }).click();
  await expect(page).toHaveURL(/\/near\?intent=coffee&from=siargao/);
});

test("an intent opens results near the city typed in, nearest first", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("combobox", { name: "Around where?" }).fill("sia");
  await expect(page.getByRole("option", { name: /Siargao/ })).toBeVisible();
  await page.getByRole("button", { name: "Eat" }).click();
  await expect(page).toHaveURL(/\/near\?intent=eat&from=siargao/);
  await expect(page.getByRole("heading", { level: 1, name: "Eat near Siargao" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Coffee" })).toHaveAttribute("href", /intent=coffee/);
});

test("the footer leads to About, and the home page tells search engines who we are", async ({ page }) => {
  await page.goto("/?intent=coffee");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /^https?:\/\/[^/?]+\/?$/);
  const data = JSON.parse((await page.locator('script[type="application/ld+json"]').first().textContent())!);
  expect(data.map((d: { "@type": string }) => d["@type"])).toEqual(["WebSite", "Organization"]);
  await page.getByRole("contentinfo").getByRole("link", { name: "About" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "What is wtggrlg?" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Siargao" })).toBeVisible();
});

test("robots.txt keeps private pages out and points at the sitemap", async ({ request }) => {
  const robots = await (await request.get("/robots.txt")).text();
  for (const path of ["/admin", "/plans", "/p/", "/preview", "/api/"]) expect(robots).toContain(`Disallow: ${path}`);
  expect(robots).toMatch(/Sitemap: .*\/sitemap\.xml/);
  const sitemap = await (await request.get("/sitemap.xml")).text();
  expect(sitemap).toContain("/siargao</loc>");
  expect(sitemap).not.toContain("secret-beach-unverified");
  // The cafés page was folded into coffee: a real redirect, so search engines follow it.
  const cafes = await request.get("/pasig/buting/cafes", { maxRedirects: 0 });
  expect([cafes.status(), cafes.headers().location]).toEqual([308, "/pasig/buting/coffee"]);
});

test("search a destination, open a place, add it to a plan and get a route", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("combobox", { name: "Around where?" }).fill("sia");
  await page.getByRole("option", { name: /Siargao/ }).click();

  await expect(page).toHaveURL(/\/siargao$/);
  await expect(page.getByRole("heading", { level: 1, name: "Siargao" })).toBeVisible();

  await page.getByRole("navigation", { name: "Filter places" }).getByRole("link", { name: "Food", exact: true }).click();
  await expect(page).toHaveURL(/category=food/);
  await page.getByRole("link", { name: /Bahay Kape/ }).click();

  await expect(page.getByRole("heading", { level: 1, name: "Bahay Kape" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Navigate" })).toHaveAttribute("href", /google\.com\/maps\/dir\/\?api=1&destination=/);

  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("status").getByText("Saved to My places")).toBeVisible();
  await page.getByRole("link", { name: "Saved in My places" }).click();

  await expect(page.getByLabel("Plan name")).toHaveValue("My places");
  await expect(page.getByRole("link", { name: "Bahay Kape" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Navigate in Google Maps" })).toHaveAttribute("href", /google\.com\/maps/);
});

test("saved places survive a reload, in one list across cities (guest session in this browser)", async ({ page }) => {
  await page.goto("/siargao");
  await page.getByRole("button", { name: /Save Cloud 9 Boardwalk to My places/ }).click();
  await page.reload();
  await expect(page.getByRole("button", { name: /Remove Cloud 9 Boardwalk from My places/ })).toBeVisible();
  await page.goto("/plans");
  await expect(page.getByRole("link", { name: /My places/ })).toContainText("1 stop");
});

test("places waiting for review are never shown", async ({ page }) => {
  await page.goto("/siargao/secret-beach-unverified");
  await expect(page.getByRole("heading", { name: "We couldn’t find that place" })).toBeVisible();
  await page.goto("/siargao");
  await expect(page.getByText("Secret Beach")).toHaveCount(0);
});

test("topic pages read like a short story: numbered places with why we like them, and no photos", async ({ page }) => {
  await page.goto("/siargao/food-trip");
  await expect(page.getByRole("heading", { level: 1, name: "Where to eat in Siargao" })).toBeVisible();
  const list = page.getByRole("list", { name: "Where to eat in Siargao" });
  await expect(list.getByRole("heading", { level: 2, name: "Bahay Kape" })).toBeVisible();
  await expect(list.getByText("Small café brewing local Mindanao beans.")).toBeVisible();
  await expect(list.getByRole("link", { name: /See the place/ }).first()).toBeVisible();
  await expect(page.locator("main img, article img")).toHaveCount(0);
  const ld = await page.locator('script[type="application/ld+json"]').first().textContent();
  expect(ld).toContain('"ItemList"');
  expect(ld).not.toContain('"image"');
});

test("a suggestion takes a nickname, asks for an email only afterwards, and remembers both", async ({ page }, info) => {
  await page.goto("/suggest");
  await page.getByLabel("Destination").selectOption({ index: 1 });
  await page.getByLabel("Name of the place").fill(`Nickname Cafe ${info.project.name} ${Date.now()}`);
  await page.locator(".fm-chip").first().click();
  await page.getByLabel("Pin on the map").fill("14.5601, 121.0702");
  await page.getByLabel("What makes it good?").fill("Quiet corner table and a barista who remembers your order.");
  await expect(page.getByLabel(/Want to help out more/)).toHaveCount(0);
  await page.getByLabel(/What should we call you/).fill("Kape Lord");
  await page.getByRole("button", { name: "Send for review" }).click();
  await expect(page.getByRole("heading", { name: "Thanks, we've got it" })).toBeVisible();

  const email = page.getByLabel(/Want to help out more/);
  await email.fill("not-an-email");
  await page.getByRole("button", { name: "Save email" }).click();
  await expect(page.getByText("That doesn't look like an email")).toBeVisible();
  await email.fill("kape@example.com");
  await page.getByRole("button", { name: "Save email" }).click();
  await expect(page.getByText("Got it. We'll only write about")).toBeVisible();

  await page.goto("/suggest");
  await expect(page.getByLabel(/What should we call you/)).toHaveValue("Kape Lord");
});

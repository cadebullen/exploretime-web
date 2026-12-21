import { test, expect, createTrip, finishTripStyle, RECOMMENDATIONS } from "./fixtures.mjs";

const names = RECOMMENDATIONS.map((p) => p.name);
const dayRegion = (page) => page.getByRole("region", { name: /^Day 1,/ });

test("add a trip: pick a city and days, land on setup", async ({ page }) => {
  await createTrip(page);
  await expect(page).toHaveURL(/\/trips\/lisbon[^/]*\/setup/);
  const trips = await page.evaluate(() => JSON.parse(localStorage.getItem("trips")));
  expect(trips).toHaveLength(1);
  expect(trips[0].destination).toBe("Lisbon, Portugal");
});

test("plan a day: stops come from recommendations and survive a reload", async ({ page }) => {
  await createTrip(page);
  await finishTripStyle(page);
  await expect(dayRegion(page)).toBeVisible();

  await dayRegion(page).getByRole("button", { name: "Plan my day for me" }).click();
  // At least one recommended place is now a stop on Day 1.
  const planned = dayRegion(page).getByText(new RegExp(names.join("|")));
  await expect(planned.first()).toBeVisible();
  const before = await planned.allTextContents();

  await page.reload();
  await expect(dayRegion(page).getByText(new RegExp(names.join("|"))).first()).toBeVisible();
  expect(await dayRegion(page).getByText(new RegExp(names.join("|"))).allTextContents()).toEqual(before);
  expect(page.apiCalls).toContain("/api/recommendations");
  expect(page.consoleErrors).toEqual([]);
});

test("trips list shows the new trip, and it opens", async ({ page }) => {
  await createTrip(page);
  await finishTripStyle(page);
  await page.goto("/trips");
  await expect(page.getByRole("heading", { name: "Lisbon", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Open plan" }).click();
  await expect(page).toHaveURL(/\/trips\/lisbon[^/]*\/day\/1/);
  await expect(dayRegion(page)).toBeVisible();
});

test("delete a trip from the trips list", async ({ page }) => {
  await createTrip(page);
  await finishTripStyle(page);
  await page.goto("/trips");
  await page.getByRole("button", { name: "Delete trip" }).click();
  await expect(page.getByText("Delete this trip and its plans?")).toBeVisible();
  await page.getByRole("button", { name: "Delete trip" }).click();
  await expect(page.getByRole("heading", { name: "Lisbon", exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("trips") ?? "[]"))).toHaveLength(0);
});

test("a crash in the page is reported to error monitoring", async ({ page }) => {
  await page.goto("/trips");
  const reported = page.waitForRequest((r) => r.url().endsWith("/api/report-error"));
  await page.evaluate(() => setTimeout(() => { throw new Error("e2e test crash"); }, 0));
  const body = JSON.parse((await reported).postData() ?? "{}");
  expect(body).toMatchObject({ message: "e2e test crash", path: "/trips" });
  page.consoleErrors.length = 0; // the crash itself is expected here
});

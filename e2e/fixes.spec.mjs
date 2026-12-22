// QA: regression tests for bugs that were fixed (ids are in QA.md).
import { test, expect, createTrip, finishTripStyle } from "./fixtures.mjs";

const tripBase = (page) => new URL(page.url()).pathname.replace(/\/day\/1.*$/, "");

test("QA-002: legal pages show headings, not raw markdown", async ({ page }) => {
  for (const [url, title] of [["/privacy", "Privacy Policy"], ["/terms", "Terms of Service"]]) {
    await page.goto(url);
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    expect(await page.getByRole("heading", { level: 2 }).count()).toBeGreaterThan(2);
    await expect(page.getByText(/^#{1,4}\s/)).toHaveCount(0);
  }
});

test("QA-003: Route page city card is readable at every phone width", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile", "phone layout");
  await createTrip(page);
  await finishTripStyle(page);
  await page.goto(`${tripBase(page)}/route`);
  const text = page.getByText(/No place to stay added yet/);
  for (const width of [320, 360, 412]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(text).toBeVisible();
    const box = await text.boundingBox();
    expect(box.width, `text width on a ${width}px screen`).toBeGreaterThan(150);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  }
});

test("QA-004: / sends new and returning visitors on, and Back doesn't trap them", async ({ page }) => {
  await page.goto("/settings");
  await page.goto("/");
  await expect(page).toHaveURL(/\/trips\/new$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/settings$/);
  await createTrip(page);
  await page.goto("/");
  await expect(page).toHaveURL(/\/trips$/);
  await expect(page.getByRole("heading", { level: 1, name: "Your trips" })).toBeVisible();
  expect(page.consoleErrors).toEqual([]);
});

test("QA-005: /trips arrives with its header, heading and footer", async ({ page, request }) => {
  const html = await (await request.get("/trips")).text();
  const body = html.replace(/<script[\s\S]*?<\/script>/g, "");
  expect(body).toMatch(/<h1[^>]*>\s*Your trips/);
  expect(body).toContain("Recommendations"); // header links
  expect(body).toMatch(/<footer/);
  // With no trips here it still goes on to Add a trip, not an endless skeleton.
  await page.goto("/trips");
  await expect(page).toHaveURL(/\/trips\/new$/);
  expect(page.consoleErrors).toEqual([]);
});

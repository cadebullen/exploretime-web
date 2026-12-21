import { test, expect, createTrip, finishTripStyle } from "./fixtures.mjs";

// Each paid Google call our API makes, by endpoint (what one request costs
// us at Google). Used to keep page loads from quietly getting expensive.
const GOOGLE = {
  "/api/recommendations": "several Text Searches",
  "/api/place-search": "Text Search",
  "/api/places": "Autocomplete",
  "/api/place-details": "Place Details",
  "/api/place-locations": "Place Details (ids only)",
  "/api/place-photo": "Place Photo",
  "/api/route": "Routes",
};

const count = (calls) => {
  const out = {};
  for (const c of calls) if (GOOGLE[c]) out[c] = (out[c] ?? 0) + 1;
  return out;
};

async function visit(page, url, settle = "networkidle") {
  page.apiCalls.length = 0;
  await page.goto(url);
  await page.waitForLoadState(settle);
  await page.waitForTimeout(800);
  return count(page.apiCalls);
}

test("Google calls per page stay within budget", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "one size is enough");
  // Text Searches behind each /api/recommendations call (the costly SKU).
  let textSearches = 0;
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (u.pathname !== "/api/recommendations") return;
    const list = (k) => (u.searchParams.get(k) ?? "").split(",").filter(Boolean).length;
    textSearches += (u.searchParams.get("base") === "0" ? 0 : 6) + list("interests") + list("diets");
  });
  await createTrip(page);
  page.apiCalls.length = 0;
  await finishTripStyle(page);
  const day1 = page.url();
  await page.getByRole("region", { name: /^Day 1,/ }).getByRole("button", { name: "Plan my day for me" }).click();
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(800);
  const planning = count(page.apiCalls);
  const trip = day1.replace(/\/day\/1.*$/, "");

  const seen = {
    "plan my day": planning,
    "day 1, first visit": await visit(page, day1),
    "day 1, again": await visit(page, day1),
    "day 2": await visit(page, `${trip}/day/2`),
    "route": await visit(page, `${trip}/route`),
    "essentials": await visit(page, `${trip}/essentials`),
    "trips list": await visit(page, "/trips"),
  };
  console.log(JSON.stringify(seen, null, 2));

  // Recommendations are the expensive one: the day's ideas (6 general
  // searches + one per interest, 2 here) and Self-care nearby (1 search),
  // once per trip in a tab, never again.
  console.log("Text Searches:", textSearches);
  expect(textSearches).toBeLessThanOrEqual(9);
  for (const [where, calls] of Object.entries(seen)) {
    expect(calls["/api/place-details"] ?? 0, where).toBeLessThanOrEqual(3);
    // The day's route plus Getting around's walk / transit / drive totals.
    expect(calls["/api/route"] ?? 0, where).toBeLessThanOrEqual(4);
    expect(calls["/api/place-search"] ?? 0, where).toBe(0);
  }
  // Coming back to pages already seen in this tab costs nothing.
  for (const where of ["day 1, again", "trips list"]) expect(seen[where], where).toEqual({});
  page.consoleErrors.length = 0;
});

// Shared setup for the signed-in tests: the real app and a real (local)
// database; only outside services are faked.
import { test as base, expect } from "@playwright/test";
import { RECOMMENDATIONS } from "../fixtures.mjs";
import { admin, signIn } from "../fixtures/seed.mjs";

const PASS = /^\/api\/(account|guest-share|notifications)/;
const outside = (path) => {
  if (path === "/api/recommendations") return { places: RECOMMENDATIONS };
  if (path === "/api/place-locations") return { locations: {} };
  if (path === "/api/route") return { legs: [] };
  if (path === "/api/currency") return { from: "USD", to: "EUR", rate: 0.92 };
  if (path.startsWith("/api/flights/")) return { configured: false, links: [], fares: [], months: [], places: [] };
  if (path === "/api/places" || path === "/api/place-search") return { predictions: [] };
  if (path === "/api/place-details") return { place: null };
  if (path === "/api/report-error") return { ok: true };
  return { days: [] };
};

export async function prepare(context) {
  await context.route("**/api/**", (r) => {
    const path = new URL(r.request().url()).pathname;
    if (PASS.test(path)) return r.continue();
    if (path === "/api/place-photo") return r.fulfill({ status: 404 });
    return r.fulfill({ json: outside(path) });
  });
  await context.route((u) => !/^(localhost|127\.0\.0\.1)$/.test(u.hostname), (r) => r.abort());
}

export const test = base.extend({
  // open(user?) → a page in its own browser, signed in as that user.
  open: async ({ browser, contextOptions }, run) => {
    const all = [];
    await run(async (user = null, trip = null) => {
      const context = await browser.newContext(contextOptions);
      all.push(context);
      await prepare(context);
      const page = await context.newPage();
      page.errors = [];
      page.on("console", (m) => m.type() === "error" && !/Failed to load resource/.test(m.text()) && page.errors.push(m.text()));
      page.on("pageerror", (e) => page.errors.push(String(e)));
      page.on("dialog", (d) => d.accept());
      if (trip) await putTrip(page, trip);
      if (user) await signIn(context, user);
      return page;
    });
    await Promise.all(all.map((c) => c.close()));
  },
});
export { expect };

export async function putTrip(page, trip) {
  await page.goto("/privacy");
  await page.evaluate(({ keys, active }) => {
    for (const [k, v] of Object.entries(keys)) localStorage.setItem(k, JSON.stringify(v));
    localStorage.setItem("activeTripId", active);
    localStorage.setItem("onboardingComplete", "true");
  }, trip);
}

// Waits until the browser's trips are in the account; returns the trip's id there.
export async function saved(page, user, path = "/trips") {
  await page.goto(path);
  let id;
  await expect.poll(async () => (id = (await admin.from("trips").select("id").eq("owner_id", user.id)).data?.[0]?.id), { message: "trip reaches the account" }).toBeTruthy();
  await expect.poll(() => page.evaluate(() => localStorage.getItem("sync:owner"))).toBe(user.id);
  return id;
}

// The sample trip's pages (addresses use the city's name).
export const TRIP = "/trips/lisbon";
export async function dayOne(page) {
  await page.goto(`${TRIP}/day/1`);
  await expect(page.getByRole("region", { name: /^Day 1,/ })).toBeVisible();
}
// Waits until the page knows who's signed in: the bell in the header (the
// footer has a Notifications link for everyone).
export const bell = (page, name = /^Notifications/) => page.getByRole("banner").getByRole("link", { name });
export const ready = (page) => expect(bell(page).first()).toBeVisible();
// The Add (or Suggest) button on an idea for the day. NEW isn't on the sample plan.
export const NEW = "Pastéis de Belém";
export async function pickIdea(page, name = NEW, button = "Add") {
  await ready(page);
  await page.locator("#ideas-h").scrollIntoViewIfNeeded();
  await page.getByRole("listitem").filter({ hasText: name }).getByRole("button", { name: button, exact: true }).click();
}
export const stops = async (tripId) => (await admin.from("trip_items").select("name").eq("trip_id", tripId)).data.map((r) => r.name).sort();

// Makes the account library (loaded after the page) arrive late, as on a
// weak connection. Everything else loads at normal speed.
export const slowAccount = (page, ms = 4000) =>
  page.context().route(/_next\/static\/.*\.js/, async (route) => {
    const res = await route.fetch().catch(() => null);
    const body = await res?.text().catch(() => null);
    if (body == null) return; // the page moved on
    if (body.includes("GoTrueClient") || body.includes("signInWithOtp")) await new Promise((r) => setTimeout(r, ms));
    await route.fulfill({ response: res, body }).catch(() => {});
  });

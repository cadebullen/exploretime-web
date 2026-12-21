// Shared setup for the end-to-end tests: answers every /api/* request with
// a small, fixed reply, so pages behave the same every run.
import { test as base, expect } from "@playwright/test";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

const place = (id, name, category, timeBlock, lat, lng) => ({
  id, name, address: `${name}, Lisbon`, rating: 4.6, ratingCount: 1200, priceLevel: 2,
  photoName: null, hours: null, location: { lat, lng }, website: null, phone: null,
  accessibility: { entrance: true, restroom: null, seating: null, parking: null },
  category, timeBlock, interest: "top_sights", mapsUrl: "https://maps.google.com/",
});

export const RECOMMENDATIONS = [
  place("ChIJcastle", "São Jorge Castle", "Culture", "Morning", 38.7139, -9.1335),
  place("ChIJtram", "Tram 28", "Culture", "Afternoon", 38.7105, -9.1366),
  place("ChIJmarket", "Time Out Market", "Food", "Afternoon", 38.7071, -9.1458),
  place("ChIJfado", "Fado in Alfama", "Nightlife", "Evening", 38.7116, -9.1301),
  place("ChIJpastel", "Pastéis de Belém", "Food", "Morning", 38.6975, -9.2033),
];

function reply(path, url) {
  if (path === "/api/places") {
    return { predictions: [{ place_id: "ChIJlisbon", description: "Lisbon, Portugal",
      structured_formatting: { main_text: "Lisbon", secondary_text: "Portugal" } }] };
  }
  if (path === "/api/place-locations") return { locations: { ChIJlisbon: { lat: 38.7223, lng: -9.1393 } } };
  if (path === "/api/place-details") {
    return { place: { id: url.searchParams.get("id"), name: "Lisbon", address: "Lisbon, Portugal", photoName: null,
      location: { lat: 38.7223, lng: -9.1393 }, hours: null } };
  }
  if (path === "/api/place-search") return { predictions: [{ id: "ChIJhotel", name: "Hotel Avenida", address: "Av. da Liberdade, Lisbon" }] };
  if (path === "/api/recommendations") return { places: RECOMMENDATIONS };
  if (path === "/api/route") return { legs: [] };
  if (path === "/api/currency") return { from: "USD", to: "EUR", rate: 0.92 };
  if (path === "/api/weather" || path === "/api/trip-weather" || path === "/api/day-weather") return { days: [] };
  if (path.startsWith("/api/flights/places")) return { places: [{ type: "city", code: "LIS", name: "Lisbon", city: "Lisbon", country: "Portugal" }] };
  if (path.startsWith("/api/flights/")) return { configured: false, links: [], fares: [], months: [] };
  if (path === "/api/city-guide") return { configured: false };
  if (path === "/api/report-error") return { ok: true };
  return null;
}

export const test = base.extend({
  page: async ({ page }, use) => {
    // Record what the page asked the API for, and fail on unexpected errors.
    page.apiCalls = [];
    page.consoleErrors = [];
    page.on("console", (m) => {
      if (m.type() === "error" && !/Failed to load resource|favicon/.test(m.text())) page.consoleErrors.push(m.text());
    });
    await page.route("**/api/**", async (route) => {
      const url = new URL(route.request().url());
      page.apiCalls.push(url.pathname);
      if (url.pathname === "/api/place-photo") return route.fulfill({ status: 200, contentType: "image/png", body: PNG });
      if (url.pathname === "/api/guest-share" && page.guestShare) return route.fulfill({ json: page.guestShare(route.request()) });
      const body = reply(url.pathname, url);
      if (body) return route.fulfill({ json: body });
      return route.fulfill({ status: 404, json: { error: `No e2e stub for ${url.pathname}` } });
    });
    // Google map tiles and fonts aren't needed for these tests.
    await page.route(/https:\/\/(maps\.googleapis|maps\.gstatic|fonts\.gstatic|fonts\.googleapis)\.com\/.*/, (r) => r.abort());
    await use(page);
  },
});

export { expect };

// Creates a 3-day Lisbon trip starting in about two weeks through the Add a
// trip page, and waits for the next page.
export async function createTrip(page) {
  await page.goto("/trips/new");
  await page.getByRole("textbox", { name: "To", exact: true }).fill("Lisb");
  await page.getByRole("button", { name: /Lisbon\s*Portugal/ }).click();
  await page.getByRole("button", { name: "Depart", exact: true }).click();
  // Next month's 10th to 12th: always in the future, whatever today is.
  await page.getByRole("button", { name: /next month/i }).click();
  await page.getByRole("gridcell", { name: "10" }).first().click();
  await page.getByRole("gridcell", { name: "12" }).first().click();
  await page.getByRole("button", { name: "Start planning" }).click();
  await page.waitForURL(/\/trips\/[^/]+\/setup/);
}

// From a new trip's setup, goes through the trip-style questions with their
// default answers and lands on Day 1.
export async function finishTripStyle(page) {
  if (/\/setup/.test(page.url())) {
    await page.getByRole("button", { name: "Skip for now" }).click();
    await page.waitForURL(/\/day\/1/);
  }
  // The day page shows either the questions or the plan once it has loaded.
  await expect(page.getByRole("region", { name: /^(Your trip style|Day 1,)/ }).first()).toBeVisible();
  for (let i = 0; i < 6; i++) {
    const region = page.getByRole("region", { name: "Your trip style" });
    if (!(await region.count())) break;
    const boxes = region.getByRole("checkbox");
    if ((await boxes.count()) && !(await region.getByRole("checkbox", { checked: true }).count())) {
      await boxes.first().click();
    }
    await region.getByRole("button", { name: /Continue|Save preferences/ }).last().click();
  }
  await expect(page.getByRole("region", { name: /^Day 1,/ })).toBeVisible();
  await expect.poll(() => page.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith("tripActivityProfile:")))).toBe(true);
}

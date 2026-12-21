// QA agent: browser tests for sign-up, flights, community, recommendations,
// budget and settings, signed out (no Supabase). Signed-in versions live in
// e2e/signed-in/ and need the local Supabase (npm run db:local).
// Every /api call is stubbed (fixtures.mjs); tests override a stub with their
// own page.route when they need a different reply.
import { test, expect, createTrip, finishTripStyle, RECOMMENDATIONS } from "./fixtures.mjs";

// Next.js keeps an empty role="alert" route announcer on every page.
const alerts = (page) => page.locator('[role="alert"]:not(#__next-route-announcer__)');
const expenseForm = (page) => page.locator("form").filter({ has: page.getByRole("heading", { name: "Add an expense" }) });
const budgetCurrency = async (page) =>
  (await page.locator('label[for="bbudget"]').textContent()).match(/in ([A-Z]{3})/)[1];

const tripBase = async (page) => {
  await createTrip(page);
  await finishTripStyle(page);
  return page.url().replace(/\/day\/1.*$/, "");
};

// ── Sign-up ─────────────────────────────────────────────────────────────
test.describe("sign-up", () => {
  test("signed out without accounts set up: says so, and offers nothing that can't work", async ({ page }) => {
    await page.goto("/signup");
    await expect(page).toHaveTitle(/Create an account/);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    for (const name of ["Create account", "Continue with Google", "Continue with Apple"]) {
      await expect(page.getByRole("button", { name })).toBeDisabled();
    }
    expect(page.consoleErrors).toEqual([]);
  });

  test("log in page links to sign-up and back", async ({ page }) => {
    await page.goto("/login");
    await expect(page).toHaveTitle(/Log in|Sign in/i);
    const toSignup = page.getByRole("link", { name: /sign up|create an account/i }).first();
    await expect(toSignup).toBeVisible();
    await toSignup.click();
    await expect(page).toHaveURL(/\/signup/);
  });

  test("a bad next= can't send people to another site", async ({ page }) => {
    await page.goto("/login?next=https://evil.example/x");
    await expect(page).toHaveURL(/localhost/);
  });
});

// ── Flights ─────────────────────────────────────────────────────────────
const AIRPORTS = {
  new: [{ type: "city", code: "NYC", name: "New York", city: "New York", country: "United States" }],
  lis: [{ type: "city", code: "LIS", name: "Lisbon", city: "Lisbon", country: "Portugal" }],
};
const LINKS = [
  { id: "google", name: "Google Flights", url: "https://www.google.com/travel/flights?q=NYC-LIS" },
  { id: "kayak", name: "Kayak", url: "https://www.kayak.com/flights/NYC-LIS" },
];
async function stubFlights(page, prices) {
  const seen = [];
  await page.route("**/api/flights/places**", (r) => {
    const term = new URL(r.request().url()).searchParams.get("term").toLowerCase();
    r.fulfill({ json: { places: AIRPORTS[term.slice(0, 3)] ?? [] } });
  });
  await page.route("**/api/flights/prices**", (r) => {
    seen.push(new URL(r.request().url()).searchParams);
    r.fulfill({ json: prices });
  });
  await page.route("**/api/flights/months**", (r) => r.fulfill({ json: { configured: prices.configured, months: [] } }));
  return seen;
}
async function pickAirport(page, label, typed, option) {
  await page.getByRole("combobox", { name: label, exact: true }).fill(typed);
  await page.getByRole("option", { name: new RegExp(option) }).click();
}

test.describe("flights", () => {
  test("search without airports explains what's missing", async ({ page }) => {
    await page.goto("/flights");
    await page.getByRole("button", { name: "Search flights" }).click();
    await expect(alerts(page)).toHaveText("Pick both airports from the suggestions.");
  });

  test("search with no fare key: booking links, no error", async ({ page }) => {
    const seen = await stubFlights(page, { configured: false, exact: true, links: LINKS, fares: [] });
    await page.goto("/flights");
    await pickAirport(page, "From", "New", "New York");
    await pickAirport(page, "To", "Lis", "Lisbon");
    await page.getByLabel("Leave").fill("2027-05-10");
    await page.getByLabel("Return (optional)").fill("2027-05-17");
    await page.getByLabel("Travelers").fill("2");
    await page.getByRole("button", { name: "Search flights" }).click();

    await expect(page.getByRole("heading", { name: "Compare and book on" })).toBeVisible();
    for (const l of LINKS) await expect(page.getByRole("link", { name: l.name })).toHaveAttribute("href", l.url);
    await expect(page.getByText(/Prices aren.t connected yet/)).toBeVisible();
    await expect(alerts(page)).toHaveCount(0);
    const q = seen.at(-1);
    expect(Object.fromEntries(q)).toMatchObject({ origin: "NYC", destination: "LIS", depart: "2027-05-10", return: "2027-05-17", adults: "2" });
    expect(page.consoleErrors).toEqual([]);
  });

  test("fares: labelled as recent prices, and cheapest-in-month when days don't match", async ({ page }) => {
    const fare = (price, transfers, hour) => ({
      price, currency: "USD", airline: "TP", flightNumber: String(200 + hour), origin: "JFK", destination: "LIS",
      departAt: `2027-05-12T${String(hour).padStart(2, "0")}:00:00-04:00`, returnAt: "2027-05-19T10:00:00+01:00",
      transfers, returnTransfers: 0, durationMin: 420, url: "https://www.aviasales.com/search/x",
    });
    await stubFlights(page, { configured: true, exact: false, links: LINKS, fares: [fare(412, 0, 9), fare(380, 1, 18)] });
    await page.goto("/flights");
    await pickAirport(page, "From", "New", "New York");
    await pickAirport(page, "To", "Lis", "Lisbon");
    await page.getByLabel("Leave").fill("2027-05-10");
    await page.getByRole("button", { name: "Search flights" }).click();

    await expect(page.getByRole("heading", { name: /2 fares \(nothing for your exact days; cheapest in May\)/ })).toBeVisible();
    await expect(page.getByText("Recent prices for one adult. The final price is on the booking site.")).toBeVisible();
    await page.getByRole("combobox", { name: "Stops" }).selectOption("0");
    await expect(page.getByRole("heading", { name: /^1 fare/ })).toBeVisible();
  });

  test("fare search failing still leaves the booking links", async ({ page }) => {
    await stubFlights(page, { configured: true, exact: true, links: LINKS, fares: [], error: "upstream timeout" });
    await page.goto("/flights");
    await pickAirport(page, "From", "New", "New York");
    await pickAirport(page, "To", "Lis", "Lisbon");
    await page.getByLabel("Leave").fill("2027-05-10");
    await page.getByRole("button", { name: "Search flights" }).click();
    await expect(page.getByText(/Fares aren.t available right now/)).toBeVisible();
    await expect(page.getByRole("link", { name: "Kayak" })).toBeVisible();
  });
});

// ── Community ───────────────────────────────────────────────────────────
test.describe("community", () => {
  test("signed out without accounts: a clear placeholder, no broken feed", async ({ page }) => {
    await page.goto("/community");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    // Clearly marked as a placeholder, and nothing on it pretends to work.
    await expect(page.getByText(/Nothing here is real yet/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Post a trip" })).toBeDisabled();
    await expect(alerts(page)).toHaveCount(0);
    expect(page.consoleErrors).toEqual([]);
  });

  test("top trips page loads", async ({ page }) => {
    await page.goto("/top-trips");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(page.consoleErrors).toEqual([]);
  });
});

// ── Recommendations ─────────────────────────────────────────────────────
test.describe("recommendations", () => {
  test("ideas page lists places for the trip", async ({ page }) => {
    await createTrip(page);
    await finishTripStyle(page);
    await page.goto("/recommendations");
    await expect(page.getByRole("heading", { name: "Ideas for your trip" })).toBeVisible();
    await expect(page.getByText(RECOMMENDATIONS[0].name).first()).toBeVisible();
    expect(page.consoleErrors).toEqual([]);
  });

  test("no trips yet: ideas page says how to start", async ({ page }) => {
    await page.goto("/recommendations");
    await expect(page.getByRole("heading", { name: "Ideas for your trip" })).toBeVisible();
    await expect(page.getByRole("link", { name: /add a trip|plan a trip|new trip/i }).first()).toBeVisible();
  });

  test("recommendations failing shows a message, not an empty page", async ({ page }) => {
    // Failing from the start, so no earlier answer is cached.
    await page.route("**/api/recommendations**", (r) => r.fulfill({ status: 500, json: { error: "Google is down" } }));
    await createTrip(page);
    await finishTripStyle(page);
    await page.goto("/recommendations");
    await expect(alerts(page).first()).toBeVisible();
    page.consoleErrors.length = 0; // the 500s are expected here
  });
});

// ── Budget ──────────────────────────────────────────────────────────────
test.describe("budget", () => {
  test("set a budget, add expenses, see what's left, survive a reload", async ({ page }) => {
    const base = await tripBase(page);
    await page.goto(`${base}/budget`);
    await expect(page.getByRole("heading", { name: "Budget", exact: true })).toBeVisible();

    const totals = page.getByRole("region", { name: "Totals" });
    await page.getByLabel(/Your budget, in/).fill("1000");
    await totals.getByRole("button", { name: "Save" }).click();
    const currency = await budgetCurrency(page);

    await expenseForm(page).getByLabel("Currency").selectOption(currency);
    await expenseForm(page).getByLabel("Amount").fill("120");
    await expenseForm(page).getByLabel("What for (optional)").fill("Fado dinner");
    await page.getByRole("button", { name: "Add expense" }).click();
    await expenseForm(page).getByLabel("Amount").fill("30.50");
    await page.getByRole("button", { name: "Add expense" }).click();

    await expect(totals.getByText("2 expenses")).toBeVisible();
    await expect(totals.getByText(/849\.50.* left|849\.5.* left/)).toBeVisible();
    await expect(page.getByText("Fado dinner")).toBeVisible();

    await page.reload();
    await expect(page.getByRole("region", { name: "Totals" }).getByText("2 expenses")).toBeVisible();
    expect(page.consoleErrors).toEqual([]);
  });

  test("going over budget says so", async ({ page }) => {
    const base = await tripBase(page);
    await page.goto(`${base}/budget`);
    await page.getByLabel(/Your budget, in/).fill("50");
    await page.getByRole("region", { name: "Totals" }).getByRole("button", { name: "Save" }).click();
    const currency = await budgetCurrency(page);
    await expenseForm(page).getByLabel("Currency").selectOption(currency);
    await expenseForm(page).getByLabel("Amount").fill("80");
    await page.getByRole("button", { name: "Add expense" }).click();
    await expect(page.getByText(/30.* over budget/)).toBeVisible();
  });

  test("zero or empty amounts aren't added", async ({ page }) => {
    const base = await tripBase(page);
    await page.goto(`${base}/budget`);
    await expenseForm(page).getByLabel("Amount").fill("0");
    await page.getByRole("button", { name: "Add expense" }).click();
    await expect(page.getByRole("region", { name: "Totals" }).getByText("0 expenses")).toBeVisible();
  });
});

// ── Settings ────────────────────────────────────────────────────────────
test.describe("settings", () => {
  test("theme switch applies at once and is remembered", async ({ page }) => {
    await page.goto("/settings");
    await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
    const theme = page.getByRole("radiogroup", { name: "Theme" });
    await theme.getByRole("radio", { name: "Dark" }).click();
    await expect(theme.getByRole("radio", { name: "Dark" })).toHaveAttribute("aria-checked", "true");
    const isDark = () => page.evaluate(() => document.documentElement.classList.contains("dark") || document.documentElement.dataset.theme === "dark");
    expect(await isDark()).toBe(true);
    await page.reload();
    expect(await isDark()).toBe(true);
    await page.goto("/trips");
    expect(await isDark()).toBe(true);
  });

  test("temperature unit is remembered", async ({ page }) => {
    await page.goto("/settings");
    const unit = page.getByRole("radiogroup", { name: "Temperature" });
    await unit.getByRole("radio", { name: "°C" }).click();
    await page.reload();
    await expect(page.getByRole("radiogroup", { name: "Temperature" }).getByRole("radio", { name: "°C" })).toHaveAttribute("aria-checked", "true");
  });

  test("export downloads this browser's trips", async ({ page }) => {
    await createTrip(page);
    await page.goto("/settings");
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download everything" }).click();
    const file = await download;
    const body = JSON.parse(await (await file.createReadStream()).toArray().then((c) => Buffer.concat(c).toString("utf8")));
    expect(JSON.stringify(body)).toContain("Lisbon, Portugal");
  });

  test("delete all trips asks first, and cancel keeps them", async ({ page }) => {
    await createTrip(page);
    await page.goto("/settings");
    const trips = () => page.evaluate(() => JSON.parse(localStorage.getItem("trips") ?? "[]").length);
    await page.getByRole("button", { name: /Delete all/ }).click();
    await page.getByRole("button", { name: "Cancel" }).click();
    expect(await trips()).toBe(1);
    await page.getByRole("button", { name: /Delete all/ }).click();
    await alerts(page).getByRole("button", { name: /Delete|Yes/ }).click();
    await expect.poll(trips).toBe(0);
    expect(await page.evaluate(() => localStorage.getItem("theme"))).not.toBe(undefined);
  });
});

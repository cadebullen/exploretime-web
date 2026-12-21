// QA: accessibility check (axe, WCAG 2.1 A/AA) on the main pages, light and
// dark. Fails on any serious or critical problem that isn't a known, logged
// bug in QA.md. When a bug is fixed, delete its line from KNOWN; when a page
// gets a new problem, fix it (or log it and add it here with its QA id).
import AxeBuilder from "@axe-core/playwright";
import { test, expect, createTrip, finishTripStyle } from "./fixtures.mjs";

// "page rule" → QA id
const KNOWN = {
  "/login label": "QA-006",
  "/signup label": "QA-006",
  "/trip/import-export label": "QA-006",
  "/trips label-content-name-mismatch": "QA-007",
  "/trips/new label-content-name-mismatch": "QA-007",
  "/trip/today link-in-text-block": "QA-008",
};

const PAGES = ["/trips", "/trips/new", "/community", "/top-trips", "/recommendations", "/flights",
  "/settings", "/notifications", "/login", "/signup", "/privacy", "/terms"];
const TRIP = ["/day/1", "/today", "/route", "/budget", "/checklist", "/essentials", "/travelers", "/import-export"];

test("no new serious accessibility problems", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "same markup on both sizes; desktop is enough");
  test.setTimeout(5 * 60_000);
  await createTrip(page);
  await finishTripStyle(page);
  const base = new URL(page.url()).pathname.replace(/\/day\/1.*$/, "");

  const found = [];
  for (const theme of ["light", "dark"]) {
    await page.evaluate((t) => localStorage.setItem("exploretime-theme", t), theme);
    for (const p of [...PAGES, ...TRIP.map((t) => "/trip" + t)]) {
      await page.goto(p.startsWith("/trip/") ? base + p.slice(5) : p);
      await page.waitForLoadState("networkidle").catch(() => {});
      const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      for (const v of violations) {
        if (!["serious", "critical"].includes(v.impact) || KNOWN[`${p} ${v.id}`]) continue;
        found.push(`${p} (${theme}): ${v.id}, ${v.help}: ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(", ")}`);
      }
    }
  }
  page.consoleErrors.length = 0;
  expect(found, "new accessibility problems").toEqual([]);
});

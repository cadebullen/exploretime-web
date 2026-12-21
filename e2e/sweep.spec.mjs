// QA sweep: every page, light and dark, on the desktop and mobile projects.
// For each one: a full-page screenshot, an axe accessibility scan (WCAG 2.1
// A/AA), sideways scrolling, console errors and the HTTP status.
// Slow and for review, so it only runs on request:
//   SWEEP=1 npx playwright test e2e/sweep.spec.mjs
// Output: test-results/sweep/<project>/<theme>/*.png and report-<project>.json
import { mkdirSync, writeFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { test, createTrip, finishTripStyle } from "./fixtures.mjs";

test.skip(!process.env.SWEEP, "set SWEEP=1 to run the page sweep");
test.setTimeout(15 * 60_000);

const PAGES = [
  "/", "/trips", "/trips/new", "/explore", "/community", "/community/trip", "/top-trips",
  "/recommendations", "/flights", "/search", "/settings", "/notifications", "/profile",
  "/login", "/signup", "/privacy", "/terms",
  "/t/00000000000000000000000000000000", "/join/00000000000000000000000000000000", "/u/nobody",
];
const TRIP_PAGES = ["", "/day/1", "/day/2", "/setup", "/today", "/route", "/budget", "/checklist",
  "/essentials", "/reserve", "/travelers", "/import-export", "/rate"];

test("sweep every page", async ({ page }, info) => {
  // One trip with a planned first day, so trip pages have something to show.
  await createTrip(page);
  await finishTripStyle(page);
  await page.getByRole("region", { name: /^Day 1,/ }).getByRole("button", { name: "Plan my day for me" }).click();
  const base = new URL(page.url()).pathname.replace(/\/day\/1.*$/, "");
  const urls = [...PAGES, ...TRIP_PAGES.map((p) => base + p)];

  const report = [];
  for (const theme of ["light", "dark"]) {
    await page.evaluate((t) => localStorage.setItem("exploretime-theme", t), theme);
    const dir = `test-results/sweep/${info.project.name}/${theme}`;
    mkdirSync(dir, { recursive: true });
    for (const url of urls) {
      page.consoleErrors.length = 0;
      const res = await page.goto(url);
      await page.waitForLoadState("networkidle").catch(() => {});
      await page.waitForTimeout(600);
      const name = (url.replace(base, "/trip") || "/").replace(/[^a-z0-9]+/gi, "_").replace(/^_|_$/g, "") || "home";
      await page.screenshot({ path: `${dir}/${name}.png`, fullPage: true });
      const layout = await page.evaluate(() => ({
        overflowX: document.documentElement.scrollWidth - window.innerWidth,
        wide: [...document.querySelectorAll("body *")]
          .filter((el) => { const r = el.getBoundingClientRect(); return r.width && r.right > window.innerWidth + 1 && getComputedStyle(el).position !== "fixed"; })
          .slice(0, 5)
          .map((el) => `${el.tagName.toLowerCase()}${el.id ? "#" + el.id : ""}.${String(el.className).split(" ").slice(0, 3).join(".")}`),
        theme: document.documentElement.dataset.theme,
        h1: [...document.querySelectorAll("h1")].map((h) => h.textContent.trim()).slice(0, 2),
      }));
      const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      report.push({
        url, name, theme, status: res?.status(),
        finalUrl: new URL(page.url()).pathname,
        ...layout,
        consoleErrors: [...page.consoleErrors],
        axe: axe.violations.map((v) => ({
          id: v.id, impact: v.impact, help: v.help, count: v.nodes.length,
          targets: v.nodes.slice(0, 4).map((n) => n.target.join(" ")),
          summary: v.nodes[0]?.failureSummary?.split("\n").slice(0, 3).join(" "),
        })),
      });
    }
  }
  writeFileSync(`test-results/sweep/report-${info.project.name}.json`, JSON.stringify(report, null, 2));
});

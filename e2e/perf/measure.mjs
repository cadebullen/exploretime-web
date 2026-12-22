// QA: page speed on a production build, the way Lighthouse's mobile test
// throttles (4x slower CPU, slow 4G). Measures LCP, CLS, total blocking time
// from long tasks after first paint, and JavaScript downloaded. Run against `next start`:
//   node e2e/perf/measure.mjs http://localhost:3220 [/path …]
// TRIP=1 saves a trip first (a returning visitor); RUNS=5 for a steadier median.
// Build and start with every key blank, so no real data or paid API is used.
import { chromium, devices } from "@playwright/test";

const base = process.argv[2] ?? "http://localhost:3220";
const paths = process.argv.slice(3).length ? process.argv.slice(3)
  : ["/", "/trips/new", "/trips", "/community", "/flights", "/recommendations", "/settings", "/login", "/privacy"];
const RUNS = Number(process.env.RUNS ?? 3);

const browser = await chromium.launch();
const rows = [];
for (const path of paths) {
  const runs = [];
  for (let i = 0; i < RUNS; i++) {
    const ctx = await browser.newContext({ ...devices["Pixel 7"] });
    const page = await ctx.newPage();
    const cdp = await ctx.newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.emulateNetworkConditions", {
      offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8,
    });
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    let js = 0;
    page.on("response", async (r) => {
      if (r.request().resourceType() === "script") {
        const len = Number((await r.allHeaders())["content-length"] ?? 0);
        js += len || (await r.body().catch(() => Buffer.alloc(0))).length;
      }
    });
    await page.addInitScript(() => {
      window.__m = { lcp: 0, cls: 0, tasks: [] };
      new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__m.lcp = e.startTime; }).observe({ type: "largest-contentful-paint", buffered: true });
      new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__m.cls += e.value; }).observe({ type: "layout-shift", buffered: true });
      new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__m.tasks.push([e.startTime, e.duration]); }).observe({ type: "longtask", buffered: true });
    });
    if (process.env.TRIP) {
      await page.addInitScript(() => {
        const day = (n) => new Date(Date.now() + n * 86400000).toISOString();
        const trip = { id: "trip_perf", destination: "Lisbon, Portugal", placeId: "ChIJlisbon", startDate: day(20), endDate: day(22) };
        localStorage.setItem("trips", JSON.stringify([trip]));
        localStorage.setItem("activeTripId", trip.id);
        localStorage.setItem("onboardingComplete", "true");
      });
    }
    const t0 = Date.now();
    await page.goto(base + path, { waitUntil: "load" });
    await page.waitForLoadState("networkidle").catch(() => {});
    await page.waitForTimeout(500);
    const m = await page.evaluate(() => ({ ...window.__m, fcp: performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? 0 }));
    // Like Lighthouse: only blocking after the first paint counts.
    const tbt = m.tasks.reduce((sum, [start, ms]) => sum + Math.max(0, start + ms - Math.max(start + 50, m.fcp)), 0);
    runs.push({ ...m, tbt, load: Date.now() - t0, js });
    await ctx.close();
  }
  const med = (k) => runs.map((r) => r[k]).sort((a, b) => a - b)[Math.floor(RUNS / 2)];
  rows.push({ path: path + (process.env.TRIP ? " +trip" : ""), fcp: med("fcp"), lcp: med("lcp"), tbt: med("tbt"), cls: med("cls"), jsKB: Math.round(med("js") / 1024) });
}
await browser.close();

// Lighthouse's "good" lines for mobile: LCP ≤ 2.5 s, TBT ≤ 200 ms, CLS ≤ 0.1.
const flag = (r) => [r.lcp > 2500 && "LCP", r.tbt > 200 && "TBT", r.cls > 0.1 && "CLS"].filter(Boolean).join(" ");
console.log("page                 FCP ms  LCP ms  TBT ms   CLS   JS KB  over");
for (const r of rows) {
  console.log(`${r.path.padEnd(20)} ${String(Math.round(r.fcp)).padStart(6)} ${String(Math.round(r.lcp)).padStart(7)} ${String(Math.round(r.tbt)).padStart(7)} ${r.cls.toFixed(3).padStart(6)} ${String(r.jsKB).padStart(7)}  ${flag(r)}`);
}

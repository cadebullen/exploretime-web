// Every page while signed in, phone and desktop, light and dark: no errors,
// no sideways scrolling, no accessibility problems (WCAG 2.1 AA).
import AxeBuilder from "@axe-core/playwright";
import { admin, makeUser, sampleTrip } from "../fixtures/seed.mjs";
import { TRIP, expect, saved, test } from "./helpers.mjs";

// Known accessibility problems, by QA.md number. Remove when fixed.
const KNOWN = { "label-content-name-mismatch .ring-2": "QA-015" };

for (const theme of ["light", "dark"]) for (const part of ["account and community", "trip"]) {
  test(`signed-in ${part} pages, ${theme}`, async ({ open }) => {
    test.setTimeout(180_000);
    const [ana, ben] = await Promise.all([makeUser("Ana"), makeUser("Ben")]);
    const trip = sampleTrip();
    const page = await open(ana, trip);
    await page.evaluate((t) => localStorage.setItem("exploretime-theme", t), theme);
    const tripId = await saved(page, ana);
    await admin.from("trips").update({ visibility: "public" }).eq("id", tripId);
    await admin.from("trip_members").insert({ trip_id: tripId, user_id: ben.id, role: "editor" });
    const { data: post } = await admin.from("posts").insert({ author_id: ana.id, body: "Hello", trip_id: tripId, destination: "Lisbon, Portugal", tags: ["trip"] }).select("id").single();
    await admin.from("post_comments").insert({ post_id: post.id, author_id: ben.id, body: "Nice" });
    await admin.from("follows").insert({ follower_id: ben.id, followee_id: ana.id });
    const paths = part === "trip"
      ? ["day/1", "travelers", "route", "today", "budget", "checklist", "essentials", "import-export"].map((x) => `${TRIP}/${x}`)
      : ["/trips", "/trips/new", "/community", "/top-trips", `/community/trip/${tripId}`, "/notifications", "/profile", `/u/${ana.username}`, `/u/${ben.username}`, "/settings"];
    const bad = [];
    for (const path of paths) {
      page.errors.length = 0;
      const res = await page.goto(path);
      await page.waitForLoadState("networkidle", { timeout: 4000 }).catch(() => {});
      if (res.status() >= 400) bad.push(`${path}: HTTP ${res.status()}`);
      if (new URL(page.url()).pathname !== path) bad.push(`${path}: went to ${new URL(page.url()).pathname}`);
      const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (wide > 1) bad.push(`${path}: scrolls sideways by ${wide}px`);
      const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      for (const v of violations) for (const n of v.nodes) {
        const what = `${v.id} ${n.target.join(" ")}`;
        if (!KNOWN[what]) bad.push(`${path}: ${what}`);
      }
      for (const e of page.errors) bad.push(`${path}: console ${e.slice(0, 200)}`);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${test.info().project.name}-${theme}${path.replace(tripId, "id").replaceAll("/", "_")}.png`, fullPage: true });
    }
    expect(bad).toEqual([]);
  });
}

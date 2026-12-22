import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { summarize, friendlyError, timeAgo, displayName, USERNAME_RE } from "@/lib/social";
import { copySharedTrip } from "@/lib/copyTrip";
import { getTrips, getDayActivities, getDayStart } from "@/lib/storage";
import { resetStorage } from "./setup/helpers.mjs";

beforeEach(resetStorage);

test("summarize averages plan and stop ratings, leaving out the owner", () => {
  const s = summarize(
    [
      { author_id: "owner", trip_item_id: null, rating: 5 },
      { author_id: "a", trip_item_id: null, rating: 4 },
      { author_id: "b", trip_item_id: null, rating: 3 },
      { author_id: "a", trip_item_id: "i1", rating: 5 },
      { author_id: "owner", trip_item_id: "i1", rating: 1 },
    ],
    "owner",
  );
  assert.deepEqual(s.plan, { avg: 3.5, count: 2 });
  assert.deepEqual(s.items.i1, { avg: 5, count: 1 });
  assert.deepEqual(summarize([], "x").plan, { avg: null, count: 0 });
});

test("friendlyError explains the errors people can cause", () => {
  assert.match(friendlyError({ code: "23505" }), /username is taken/);
  assert.match(friendlyError({ code: "42501" }), /signed in/);
  assert.match(friendlyError({ code: "XX000" }), /Try again/);
  assert.equal(friendlyError(null), null);
});

test("usernames: 3 to 30 letters, numbers or underscores", () => {
  assert.ok(USERNAME_RE.test("ana_r"));
  assert.ok(!USERNAME_RE.test("an"));
  assert.ok(!USERNAME_RE.test("ana r"));
  assert.ok(!USERNAME_RE.test("a".repeat(31)));
});

test("timeAgo and displayName", () => {
  const now = Date.parse("2026-12-10T12:00:00Z");
  assert.equal(timeAgo("2026-12-10T11:59:40Z", now), "just now");
  assert.equal(timeAgo("2026-12-10T11:00:00Z", now), "1 hour ago");
  assert.equal(timeAgo("2026-12-07T12:00:00Z", now), "3 days ago");
  assert.equal(displayName({ display_name: "Ana" }), "Ana");
  assert.equal(displayName({ username: "ana" }), "@ana");
  assert.equal(displayName(null), "Traveler");
});

test("copying a shared trip moves every stop to your dates, without bookings or notes", () => {
  const shared = {
    trip: { id: "c1", destination: "Porto, Portugal", place_id: "p", start_date: "2026-03-10", end_date: "2026-03-12" },
    items: [
      { id: "1", day: "2026-03-10", position: 0, name: "Café", place: { id: "cafe", booked: true, note: "conf 123" }, time_block: "Morning" },
      { id: "2", day: "2026-03-12", position: 0, name: "Port cellar", place: { id: "cellar" }, time_block: "Evening" },
    ],
    days: [{ day: "2026-03-11", start_place: { id: "hotel", name: "Hotel" } }],
  };
  const copy = copySharedTrip(shared, "2027-05-01");
  assert.equal(getTrips().length, 1);
  assert.equal(copy.copiedFrom, "c1");
  const d1 = getDayActivities(copy, "2027-05-01");
  assert.deepEqual(d1.map((s) => s.id), ["cafe"]);
  assert.equal("booked" in d1[0], false);
  assert.equal("note" in d1[0], false);
  assert.deepEqual(getDayActivities(copy, "2027-05-03").map((s) => s.id), ["cellar"]);
  assert.equal(getDayStart(copy, "2027-05-02").name, "Hotel");
});

test("two settings changed in quick succession are both saved", async () => {
  let row = null;
  const wait = () => new Promise((r) => setTimeout(r, 5));
  let failNext = false;
  const sb = { from: () => ({
    select: () => ({ maybeSingle: async () => { const data = row; await wait(); return { data }; } }),
    upsert: async (r) => { await wait(); if (failNext) { failNext = false; return { error: new Error("offline") }; } row = r; return {}; },
  }) };
  const { saveSettings } = await import("@/lib/notifications");
  await Promise.all([
    saveSettings(sb, "u1", { email: { follow: true } }),
    saveSettings(sb, "u1", { defaultVisibility: "public" }),
    saveSettings(sb, "u1", { prefs: { units: "metric" } }),
  ]);
  assert.equal(row.email.follow, true);
  assert.equal(row.default_visibility, "public");
  assert.equal(row.prefs.units, "metric");

  failNext = true;
  const failed = saveSettings(sb, "u1", { defaultVisibility: "private" });
  const next = saveSettings(sb, "u1", { email: { like: true } });
  await assert.rejects(failed, /offline/);
  await next;
  assert.equal(row.email.like, true, "a failed save doesn't block the next one");
});

test("getSharedTrip() asks for the style answers, so a copy opens on its plan", async () => {
  let asked;
  const result = Promise.resolve({ data: [] });
  const q = { eq: () => q, order: () => q, then: (...a) => result.then(...a), maybeSingle: async () => ({ data: { id: "t1", activity_profile: { vibe: "chill" } } }) };
  const sb = { from: (table) => ({ select: (cols) => { if (table === "trips") asked = cols; return q; } }) };
  const { getSharedTrip } = await import("@/lib/social");
  const { trip } = await getSharedTrip(sb, "t1");
  assert.match(asked, /\bactivity_profile\b/);
  assert.equal(trip.activity_profile.vibe, "chill");
});

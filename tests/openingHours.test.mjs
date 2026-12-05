import { test } from "node:test";
import assert from "node:assert/strict";
import { formatClock, hoursLabel, openTimesOfDay, availabilityAt } from "@/lib/openingHours";

// Mon–Sat 9:00–17:00, closed Sunday.
const shop = [1, 2, 3, 4, 5, 6].map((day) => ({ open: { day, hour: 9, minute: 0 }, close: { day, hour: 17, minute: 0 } }));
// A bar open Fri 20:00 until Sat 02:00.
const bar = [{ open: { day: 5, hour: 20, minute: 0 }, close: { day: 6, hour: 2, minute: 0 } }];
const always = [{ open: { day: 0, hour: 0, minute: 0 } }];

const monday = new Date(2026, 11, 7); // a Monday
const friday = new Date(2026, 11, 11);
const sunday = new Date(2026, 11, 13);

test("formatClock shows 12-hour times and wraps past midnight", () => {
  assert.equal(formatClock(9 * 60), "9 AM");
  assert.equal(formatClock(9 * 60 + 5), "9:05 AM");
  assert.equal(formatClock(12 * 60), "12 PM");
  assert.equal(formatClock(0), "12 AM");
  assert.equal(formatClock(25 * 60 + 30), "1:30 AM");
});

test("hoursLabel: open hours, closed days, 24 hours and unknown", () => {
  assert.equal(hoursLabel(shop, monday), "Open 9 AM – 5 PM");
  assert.equal(hoursLabel(shop, sunday), "Closed");
  assert.equal(hoursLabel(always, monday), "Open 24 hours");
  assert.equal(hoursLabel(null, monday), null);
  assert.equal(hoursLabel([], monday), null);
});

test("openTimesOfDay lists the times of day a place is open", () => {
  assert.deepEqual(openTimesOfDay(shop, monday), ["Morning", "Afternoon"]);
  assert.deepEqual(openTimesOfDay(shop, sunday), []);
  assert.deepEqual(openTimesOfDay(bar, friday), ["Evening"]);
  assert.equal(openTimesOfDay(undefined, monday), null);
});

test("availabilityAt: open, not open yet, closed by then, closed all day", () => {
  assert.deepEqual(availabilityAt(shop, monday, 10 * 60), { ok: true });
  assert.deepEqual(availabilityAt(shop, monday, 8 * 60), { ok: false, reason: "not-open-yet", opensAt: 9 * 60 });
  assert.deepEqual(availabilityAt(shop, monday, 18 * 60), { ok: false, reason: "closed", closesAt: 17 * 60 });
  assert.equal(availabilityAt(shop, sunday, 10 * 60).reason, "closed-day");
  assert.equal(availabilityAt(null, monday, 600), null);
});

test("availabilityAt counts after-midnight visits on the evening they start", () => {
  assert.deepEqual(availabilityAt(bar, friday, 25 * 60), { ok: true });
});

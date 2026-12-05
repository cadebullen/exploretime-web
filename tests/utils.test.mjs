import { test } from "node:test";
import assert from "node:assert/strict";
import { dayKey, getDaysArray, nextRange, getCurrencyForCity, getCityName } from "@/lib/utils";

test("dayKey uses the local date, zero-padded", () => {
  assert.equal(dayKey(new Date(2026, 0, 5, 23, 59)), "2026-01-05");
  assert.equal(dayKey(new Date(2026, 11, 31)), "2026-12-31");
});

test("getDaysArray includes both the first and last day", () => {
  const days = getDaysArray(new Date(2026, 11, 9), new Date(2026, 11, 11));
  assert.deepEqual(days.map((d) => d.label), ["Day 1", "Day 2", "Day 3"]);
  assert.equal(dayKey(days[2].date), "2026-12-11");
});

test("getDaysArray gives a one-day trip when start and end match", () => {
  assert.equal(getDaysArray(new Date(2026, 5, 1), new Date(2026, 5, 1)).length, 1);
});

test("getDaysArray crosses month and year ends", () => {
  const days = getDaysArray(new Date(2026, 11, 30), new Date(2027, 0, 2));
  assert.deepEqual(days.map((d) => dayKey(d.date)), ["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]);
});

test("nextRange: first click sets only the start", () => {
  const d = new Date(2026, 5, 10);
  assert.deepEqual(nextRange({ from: undefined, to: undefined }, d), { from: d, to: undefined });
});

test("nextRange: second click sets the end, in either order", () => {
  const a = new Date(2026, 5, 10);
  const b = new Date(2026, 5, 14);
  assert.deepEqual(nextRange({ from: a }, b), { from: a, to: b });
  assert.deepEqual(nextRange({ from: b }, a), { from: a, to: b });
});

test("nextRange: clicking the start again makes a one-day trip", () => {
  const a = new Date(2026, 5, 10);
  assert.deepEqual(nextRange({ from: a }, a), { from: a, to: a });
});

test("nextRange: a click after a full range starts a new one", () => {
  const a = new Date(2026, 5, 10);
  const b = new Date(2026, 5, 14);
  const c = new Date(2026, 6, 1);
  assert.deepEqual(nextRange({ from: a, to: b }, c), { from: c, to: undefined });
});

test("nextRange ignores a missing day", () => {
  const r = { from: new Date(2026, 5, 10) };
  assert.equal(nextRange(r, undefined), r);
});

test("getCurrencyForCity uses the country first", () => {
  assert.equal(getCurrencyForCity("Lisbon, Portugal"), "EUR");
  assert.equal(getCurrencyForCity("Miami, FL, USA"), "USD");
  assert.equal(getCurrencyForCity("Tokyo, Japan"), "JPY");
});

test("getCurrencyForCity returns null for an unknown place", () => {
  assert.equal(getCurrencyForCity("Nowhere, Atlantis"), null);
});

test("getCityName is the part before the first comma", () => {
  assert.equal(getCityName("Mexico City, CDMX, Mexico"), "Mexico City");
});

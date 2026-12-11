import { test } from "node:test";
import assert from "node:assert/strict";
import { clockOf, dayOf, durationLabel, stopsLabel, leavesPart, filterFares, fareTags, nextMonths, monthName } from "@/lib/flightsView";

const f = (price, transfers, departAt, durationMin, airline = "TP") => ({ price, transfers, departAt, durationMin, airline });
const fares = [
  f(500, 1, "2027-01-10T10:55:00-05:00", 925, "TP"),
  f(420, 2, "2027-01-10T00:40:00-05:00", 1295, "UA"),
  f(610, 0, "2027-01-10T13:30:00-05:00", 855, "TP"),
];

test("times and durations read like the design", () => {
  assert.equal(clockOf("2027-01-10T18:30:00-05:00"), "6:30 PM");
  assert.equal(clockOf("2027-01-10T09:00:00+01:00"), "9 AM");
  assert.equal(dayOf("2027-01-10T18:30:00-05:00"), "Sun, Jan 10");
  assert.equal(durationLabel(925), "15 h 25 m");
  assert.equal(durationLabel(120), "2 h");
  assert.equal(stopsLabel(0), "Nonstop");
  assert.equal(stopsLabel(2), "2 stops");
});

test("leavesPart sorts departures into parts of the day", () => {
  assert.equal(leavesPart("2027-01-10T00:40:00Z"), "overnight");
  assert.equal(leavesPart("2027-01-10T10:55:00Z"), "morning");
  assert.equal(leavesPart("2027-01-10T13:30:00Z"), "afternoon");
  assert.equal(leavesPart("2027-01-10T19:00:00Z"), "evening");
});

test("filterFares filters by stops, time and airline, and sorts", () => {
  assert.deepEqual(filterFares(fares).map((x) => x.price), [420, 500, 610]);
  assert.deepEqual(filterFares(fares, { stops: "0" }).map((x) => x.price), [610]);
  assert.deepEqual(filterFares(fares, { stops: "1" }).map((x) => x.price), [500, 610]);
  assert.deepEqual(filterFares(fares, { leaves: "overnight" }).map((x) => x.price), [420]);
  assert.deepEqual(filterFares(fares, { airline: "TP", sort: "duration" }).map((x) => x.price), [610, 500]);
  assert.deepEqual(filterFares(fares, { sort: "depart" }).map((x) => x.price), [420, 500, 610]);
});

test("fareTags marks the cheapest and fastest", () => {
  assert.deepEqual(fareTags(fares), { 1: "Cheapest", 2: "Fastest" });
  assert.deepEqual(fareTags([fares[0]]), { 0: "Cheapest" });
  assert.deepEqual(fareTags([]), {});
});

test("nextMonths starts this month and crosses the year", () => {
  assert.deepEqual(nextMonths(3, new Date(2026, 10, 20)), ["2026-11", "2026-12", "2027-01"]);
  assert.equal(monthName("2027-01"), "Jan");
});

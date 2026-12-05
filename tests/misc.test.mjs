import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { toUnit, formatTemp } from "@/lib/units";
import { describeWeatherCode, isWet } from "@/lib/weatherCodes";
import { priceLabel } from "@/lib/placeCategories";
import { getHomeCurrency, setHomeCurrency, formatMoney } from "@/lib/prefs";
import { getTravelers, saveTravelers, initials } from "@/lib/travelers";
import { countWord, tripDateRange, daysUntil, tripTiming } from "@/lib/useTripPage";
import { addTrip } from "@/lib/storage";
import { getDaysArray } from "@/lib/utils";
import { resetStorage, tripFields } from "./setup/helpers.mjs";

beforeEach(resetStorage);

test("temperatures convert and round", () => {
  assert.equal(toUnit(20, "F"), 68);
  assert.equal(toUnit(20.4, "C"), 20);
  assert.equal(toUnit(null, "F"), null);
  assert.equal(formatTemp(0, "F", true), "32°F");
  assert.equal(formatTemp(undefined, "C"), "–");
});

test("weather codes and wet weather", () => {
  assert.equal(describeWeatherCode(0).condition, "Clear");
  assert.equal(describeWeatherCode(63).condition, "Rain");
  assert.equal(describeWeatherCode(1234).condition, "—");
  assert.equal(isWet(61), true);
  assert.equal(isWet(3), false);
});

test("price labels", () => {
  assert.equal(priceLabel(0), "Free");
  assert.equal(priceLabel(3), "$$$");
  assert.equal(priceLabel(null), null);
});

test("home currency defaults to USD and is remembered", () => {
  assert.equal(getHomeCurrency(), "USD");
  setHomeCurrency("EUR");
  assert.equal(getHomeCurrency(), "EUR");
});

test("formatMoney shows whole amounts without cents", () => {
  assert.equal(formatMoney(12, "USD"), "$12");
  assert.equal(formatMoney(12.5, "USD"), "$12.50");
  assert.match(formatMoney(1000, "EUR"), /1,000/);
});

test("travelers default to just you, and are saved per trip", () => {
  const t = addTrip(tripFields());
  assert.deepEqual(getTravelers(t).map((p) => p.id), ["you"]);
  saveTravelers(t, [...getTravelers(t), { id: "p1", name: "Jordan Lee" }]);
  assert.equal(getTravelers(t).length, 2);
  assert.equal(getTravelers(addTrip(tripFields({ city: "Kyoto, Japan" }))).length, 1);
  assert.equal(initials("jordan lee smith"), "JL");
});

test("countWord spells small numbers", () => {
  assert.equal(countWord(5), "five");
  assert.equal(countWord(42), "42");
});

test("tripDateRange shortens ranges inside one month", () => {
  const same = getDaysArray(new Date(2026, 11, 9), new Date(2026, 11, 19));
  assert.equal(tripDateRange(same), "December 9 to 19, 2026");
  const cross = getDaysArray(new Date(2026, 11, 30), new Date(2027, 0, 2));
  assert.equal(tripDateRange(cross), "December 30 to January 2, 2027");
  assert.equal(tripDateRange([]), "");
});

test("tripTiming describes how far away a trip is, or which day it is", () => {
  const far = { ...tripFields({ offset: 90 }) };
  assert.match(tripTiming(far, getDaysArray(far.startDate, far.endDate)), /^About 3 months to go$/);
  const soon = tripFields({ offset: 1 });
  assert.equal(tripTiming(soon, getDaysArray(soon.startDate, soon.endDate)), "Starts tomorrow");
  const now = tripFields({ offset: -1, length: 3 });
  assert.equal(daysUntil(now), -1);
  assert.equal(tripTiming(now, getDaysArray(now.startDate, now.endDate)), "Day 2 of 3");
  const over = tripFields({ offset: -10, length: 3 });
  assert.equal(tripTiming(over, getDaysArray(over.startDate, over.endDate)), "This trip is over");
});

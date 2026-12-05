import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { addTrip, saveDayActivities, saveDayMeta } from "@/lib/storage";
import { dayKey, getDaysArray } from "@/lib/utils";
import { tripDays, allStops, placeToStop } from "@/lib/tripPlan";
import { resetStorage, tripFields, stop } from "./setup/helpers.mjs";

beforeEach(resetStorage);

test("tripDays returns every day with its stops in order and rough times", () => {
  const trip = addTrip(tripFields({ length: 2 }));
  const [d1] = getDaysArray(trip.startDate, trip.endDate);
  saveDayActivities(trip, dayKey(d1.date), [stop("eve", "Evening", { durationMin: 60 }), stop("mor", "Morning", { durationMin: 60 })]);
  saveDayMeta(trip, dayKey(d1.date), { startTime: 8 * 60 });
  const days = tripDays(trip);
  assert.equal(days.length, 2);
  assert.deepEqual(days[0].stops.map((s) => s.id), ["mor", "eve"]);
  assert.equal(days[0].times.mor.arrive, 8 * 60);
  assert.equal(days[0].times.eve.arrive, 17 * 60);
  assert.deepEqual(days[1].stops, []);
});

test("allStops lists stops across days with their day", () => {
  const trip = addTrip(tripFields({ length: 2 }));
  const days = getDaysArray(trip.startDate, trip.endDate);
  saveDayActivities(trip, dayKey(days[1].date), [stop("x")]);
  const all = allStops(trip);
  assert.equal(all.length, 1);
  assert.equal(all[0].day.n, 2);
});

test("placeToStop keeps the fields the plan needs, including reservations", () => {
  const s = placeToStop({ id: "p", name: "Bistro", address: "1 St", category: "Food", timeBlock: "Evening", reservable: true, mapsUrl: "m", extra: "dropped" });
  assert.equal(s.reservable, true);
  assert.equal(s.timeBlock, "Evening");
  assert.equal("extra" in s, false);
  assert.equal(placeToStop({ id: "q", timeBlock: "Morning" }, "Afternoon").timeBlock, "Afternoon");
  assert.equal(placeToStop({ id: "q" }).website, null);
});

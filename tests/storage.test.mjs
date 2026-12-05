import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  getTrips, addTrip, updateTrip, deleteTrip, getActiveTrip, setActiveTrip,
  tripSlug, findTripBySlug, dayPath, tripPath,
  getDayActivities, saveDayActivities, getTripActivityProfile, saveTripActivityProfile,
  getDayStart, saveDayStart, getTripData, saveTripData,
} from "@/lib/storage";
import { resetStorage, tripFields } from "./setup/helpers.mjs";

beforeEach(resetStorage);

test("addTrip saves the trip with an id and makes it active", () => {
  const t = addTrip(tripFields());
  assert.match(t.id, /^trip_/);
  assert.equal(getTrips().length, 1);
  assert.equal(getActiveTrip().id, t.id);
  assert.equal(localStorage.getItem("onboardingComplete"), "true");
});

test("updateTrip changes fields but keeps the id", () => {
  const t = addTrip(tripFields());
  const u = updateTrip(t.id, { destination: "Porto, Portugal", id: "hacked" });
  assert.equal(u.id, t.id);
  assert.equal(getTrips()[0].destination, "Porto, Portugal");
});

test("deleteTrip removes the trip and everything saved for it", () => {
  const keep = addTrip(tripFields({ city: "Kyoto, Japan" }));
  const gone = addTrip(tripFields());
  saveDayActivities(gone, "2026-12-09", [{ id: "x" }]);
  saveTripActivityProfile(gone, { vibe: "raw-nature" });
  saveDayStart(gone, "2026-12-09", { id: "hotel" });
  saveTripData(gone, "budget", { expenses: [] });
  saveTripData(keep, "budget", { expenses: [1] });
  deleteTrip(gone.id);
  assert.deepEqual(getTrips().map((t) => t.id), [keep.id]);
  assert.ok(!Object.keys(localStorage).some((k) => k.includes(gone.id)), "leftover keys");
  assert.deepEqual(getTripData(keep, "budget", null), { expenses: [1] });
  assert.equal(getActiveTrip().id, keep.id);
});

test("deleting the last trip clears the active trip and onboarding flag", () => {
  const t = addTrip(tripFields());
  deleteTrip(t.id);
  assert.equal(getTrips().length, 0);
  assert.equal(localStorage.getItem("activeTripId"), null);
  assert.equal(localStorage.getItem("onboardingComplete"), null);
});

test("slugs use the city, plus the start date when a city repeats", () => {
  const a = addTrip(tripFields({ city: "São Paulo, Brazil", offset: 5 }));
  assert.equal(tripSlug(a), "sao-paulo");
  const b = addTrip(tripFields({ city: "São Paulo, Brazil", offset: 40 }));
  assert.match(tripSlug(a), /^sao-paulo-\d{4}-\d{2}-\d{2}$/);
  assert.notEqual(tripSlug(a), tripSlug(b));
  assert.equal(findTripBySlug(tripSlug(b)).id, b.id);
  assert.equal(findTripBySlug("nope"), null);
});

test("dayPath and tripPath build trip addresses", () => {
  const t = addTrip(tripFields({ city: "Lisbon, Portugal" }));
  assert.equal(dayPath(t, 2), "/trips/lisbon/day/2");
  assert.equal(tripPath(t, "budget"), "/trips/lisbon/budget");
});

test("per-day and per-trip data are kept apart by trip", () => {
  const a = addTrip(tripFields({ city: "Lisbon, Portugal" }));
  const b = addTrip(tripFields({ city: "Porto, Portugal" }));
  saveDayActivities(a, "2026-12-09", [{ id: "1" }]);
  assert.deepEqual(getDayActivities(a, "2026-12-09"), [{ id: "1" }]);
  assert.deepEqual(getDayActivities(b, "2026-12-09"), []);
  saveTripActivityProfile(a, { vibe: "x" });
  assert.equal(getTripActivityProfile(b), null);
  assert.equal(getDayStart(a, "2026-12-09"), null);
  assert.equal(getTripData(a, "missing", "fallback"), "fallback");
});

test("corrupt saved data falls back instead of crashing", () => {
  const t = addTrip(tripFields());
  localStorage.setItem(`tripData:${t.id}:budget`, "{not json");
  assert.equal(getTripData(t, "budget", "fallback"), "fallback");
});

test("a trip saved by the old single-trip version is migrated", () => {
  localStorage.setItem("currentTrip", JSON.stringify(tripFields({ city: "Rome, Italy" })));
  const trips = getTrips();
  assert.equal(trips.length, 1);
  assert.equal(trips[0].destination, "Rome, Italy");
  assert.ok(trips[0].id);
  assert.equal(localStorage.getItem("currentTrip"), null);
});

test("setActiveTrip switches the active trip", () => {
  const a = addTrip(tripFields());
  const b = addTrip(tripFields({ city: "Kyoto, Japan" }));
  setActiveTrip(a.id);
  assert.equal(getActiveTrip().id, a.id);
  assert.equal(getActiveTrip().id !== b.id, true);
});

test("saving trip data tells open trip pages to refresh", () => {
  const t = addTrip(tripFields());
  let heard = 0;
  const realDispatch = globalThis.dispatchEvent;
  globalThis.dispatchEvent = (e) => {
    if (e.type === "exploretime:tripdata") heard++;
    return true;
  };
  try {
    saveTripData(t, "travelers", []);
  } finally {
    globalThis.dispatchEvent = realDispatch;
  }
  assert.equal(heard, 1);
});

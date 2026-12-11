import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { addTrip, getTrips, saveDayActivities, saveTripData, getTripData, getDayActivities, saveTripActivityProfile, getTripActivityProfile } from "@/lib/storage";
import { tripKeys, buildTripFile, importTripFile } from "@/lib/tripFile";
import { resetStorage, tripFields } from "./setup/helpers.mjs";

beforeEach(resetStorage);

test("a trip file holds the trip and only its own saved data", () => {
  const a = addTrip(tripFields());
  const b = addTrip(tripFields({ city: "Kyoto, Japan" }));
  saveDayActivities(a, "2026-12-09", [{ id: "x" }]);
  saveTripData(a, "budget", { expenses: [{ amount: 3 }] });
  saveTripActivityProfile(a, { vibe: "raw-nature" });
  saveTripData(b, "budget", { expenses: [] });
  const file = buildTripFile(a);
  assert.equal(file.exploretime, 1);
  assert.equal(file.trip.id, a.id);
  assert.deepEqual(Object.keys(file.data).sort(), ["dayActivities:2026-12-09", "tripActivityProfile", "tripData:budget"]);
});

test("importing a trip file adds a new trip with the same plans", () => {
  const a = addTrip(tripFields());
  saveDayActivities(a, "2026-12-09", [{ id: "x" }]);
  saveTripData(a, "checklist", { done: { passport: true }, custom: [] });
  saveTripActivityProfile(a, { vibe: "coastal-sunny" });
  const file = JSON.parse(JSON.stringify(buildTripFile(a)));
  const copy = importTripFile(file);
  assert.notEqual(copy.id, a.id);
  assert.equal(getTrips().length, 2);
  assert.deepEqual(getDayActivities(copy, "2026-12-09"), [{ id: "x" }]);
  assert.deepEqual(getTripData(copy, "checklist", null), { done: { passport: true }, custom: [] });
  assert.deepEqual(getTripActivityProfile(copy), { vibe: "coastal-sunny" });
});

test("trip ids with colons (older trips) still match only their own keys", () => {
  const old = { id: "place|2026-12-09T05:00:00.000Z|2026-12-12T05:00:00.000Z", destination: "Rome, Italy" };
  localStorage.setItem(`dayActivities:${old.id}:2026-12-09`, "[]");
  localStorage.setItem(`tripData:${old.id}:budget`, "{}");
  localStorage.setItem("tripData:place|2026-12-09T05:00:00.000Z|other:budget", "{}");
  assert.equal(tripKeys(old).length, 2);
});

test("importing something that isn't a trip file throws and adds nothing", () => {
  assert.throws(() => importTripFile({ hello: "world" }));
  assert.throws(() => importTripFile({ exploretime: 1, trip: { destination: "X" } }));
  assert.equal(getTrips().length, 0);
});

test("importing reports each part through storage, so it syncs", async () => {
  const { onStorageChange } = await import("@/lib/storage");
  const a = addTrip(tripFields());
  saveDayActivities(a, "2026-12-09", [{ id: "x" }]);
  saveTripData(a, "budget", { expenses: [] });
  const file = JSON.parse(JSON.stringify(buildTripFile(a)));
  const seen = [];
  const stop = onStorageChange((e) => seen.push(e));
  importTripFile(file);
  stop?.();
  assert.ok(seen.length >= 3, `expected change events, got ${seen.length}`);
});

test("unknown keys in a trip file are ignored", () => {
  const a = addTrip(tripFields());
  const file = { ...buildTripFile(a), data: { "evil:key": 1, "dayActivities:2026-12-09": [{ id: "y" }] } };
  const copy = importTripFile(file);
  assert.equal(localStorage.getItem(`evil:${copy.id}:key`), null);
  assert.deepEqual(getDayActivities(copy, "2026-12-09"), [{ id: "y" }]);
});

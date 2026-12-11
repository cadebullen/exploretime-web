import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  addTrip, getTrips, deleteTrip, saveDayActivities, getDayActivities, saveDayStart, getDayStart,
  saveTripActivityProfile, getTripActivityProfile, getChangedTripIds, updateTrip,
} from "@/lib/storage";
import { tripToRow, rowToTrip, stopToRow, rowToStop, syncNow, pullTrips } from "@/lib/cloudSync";
import { dayKey, getDaysArray } from "@/lib/utils";
import { fakeSupabase } from "./setup/fakeSupabase.mjs";
import { resetStorage, tripFields, stop } from "./setup/helpers.mjs";

beforeEach(resetStorage);
const USER = "user-1";
const firstDay = (t) => dayKey(getDaysArray(t.startDate, t.endDate)[0].date);

test("trip rows keep the local id and use plain dates", () => {
  const t = addTrip(tripFields({ city: "Lisbon, Portugal" }));
  const row = tripToRow(t, { vibe: "x" });
  assert.equal(row.legacy_id, t.id);
  assert.match(row.start_date, /^\d{4}-\d{2}-\d{2}$/);
  assert.deepEqual(row.activity_profile, { vibe: "x" });
  const back = rowToTrip({ ...row, id: "c1" });
  assert.equal(back.id, t.id);
  assert.equal(dayKey(new Date(back.startDate)), row.start_date);
});

test("a stop survives the trip to the database and back", () => {
  const s = stop("ChIJ1", "Evening", { fixedTime: 1140, location: { lat: 1, lng: 2 }, booked: true, interest: "food" });
  const row = stopToRow(s, "trip", "2026-12-09", 3);
  assert.equal(row.time_block, "Evening");
  assert.equal(row.fixed_time, 1140);
  assert.deepEqual([row.lat, row.lng], [1, 2]);
  assert.deepEqual(rowToStop(row), s);
});

test("bad values don't break the row", () => {
  const row = stopToRow({ name: "", timeBlock: "Night", fixedTime: NaN }, "t", "2026-12-09", 0);
  assert.equal(row.name, "Untitled stop");
  assert.equal(row.time_block, null);
  assert.equal(row.fixed_time, null);
});

test("adding and editing trips marks them as changed", () => {
  const t = addTrip(tripFields());
  assert.deepEqual(getChangedTripIds(), [t.id]);
});

test("first sync uploads trips with their plans and clears the changes", async () => {
  const sb = fakeSupabase();
  const t = addTrip(tripFields());
  saveDayActivities(t, firstDay(t), [stop("a"), stop("b", "Afternoon")]);
  saveDayStart(t, firstDay(t), { id: "hotel", name: "Hotel" });
  saveTripActivityProfile(t, { vibe: "coastal-sunny" });
  const result = await syncNow(sb, USER);
  assert.equal(result.pushed, 1);
  assert.equal(sb.db.trips.length, 1);
  assert.equal(sb.db.trips[0].owner_id, USER);
  assert.deepEqual(sb.db.trip_items.map((i) => i.name), ["Place a", "Place b"]);
  assert.equal(sb.db.trip_days[0].start_place.name, "Hotel");
  assert.equal(getTrips()[0].cloudId, sb.db.trips[0].id);
  assert.deepEqual(getChangedTripIds(), []);
});

test("a second sync with no changes uploads nothing", async () => {
  const sb = fakeSupabase();
  addTrip(tripFields());
  await syncNow(sb, USER);
  const before = sb.calls.length;
  const result = await syncNow(sb, USER);
  assert.equal(result.pushed, 0);
  assert.ok(sb.calls.slice(before).every((c) => c.op === "select"));
});

test("editing a plan re-uploads it in order", async () => {
  const sb = fakeSupabase();
  const t = addTrip(tripFields());
  saveDayActivities(t, firstDay(t), [stop("a"), stop("b")]);
  await syncNow(sb, USER);
  saveDayActivities(t, firstDay(t), [stop("b"), stop("a"), stop("c")]);
  await syncNow(sb, USER);
  const items = sb.db.trip_items.sort((x, y) => x.position - y.position).map((i) => i.place_id);
  assert.deepEqual(items, ["b", "a", "c"]);
  assert.equal(sb.db.trips.length, 1);
});

test("deleting a synced trip deletes it from the account", async () => {
  const sb = fakeSupabase();
  const t = addTrip(tripFields());
  await syncNow(sb, USER);
  deleteTrip(t.id);
  await syncNow(sb, USER);
  assert.equal(sb.db.trips.length, 0);
});

test("a new device gets the account's trips with their plans", async () => {
  const sb = fakeSupabase();
  const t = addTrip(tripFields({ city: "Kyoto, Japan" }));
  saveDayActivities(t, firstDay(t), [stop("temple", "Morning", { location: { lat: 35, lng: 135 } })]);
  saveTripActivityProfile(t, { vibe: "raw-nature" });
  await syncNow(sb, USER);

  resetStorage(); // the other device
  const r = await syncNow(sb, USER);
  assert.equal(r.added, 1);
  const [copy] = getTrips();
  assert.equal(copy.destination, "Kyoto, Japan");
  assert.equal(copy.id, t.id);
  assert.deepEqual(getDayActivities(copy, firstDay(copy)).map((s) => s.id), ["temple"]);
  assert.deepEqual(getTripActivityProfile(copy), { vibe: "raw-nature" });
  assert.deepEqual(getChangedTripIds(), [], "pulled data isn't sent straight back");
  assert.equal(r.pushed, 0);
});

test("changes made on another device replace this browser's copy", async () => {
  const sb = fakeSupabase();
  const t = addTrip(tripFields());
  await syncNow(sb, USER);
  // Another device edits the plan and the trip row's updated_at moves on.
  sb.db.trip_items.push({ id: "x", trip_id: sb.db.trips[0].id, day: firstDay(t), position: 0, name: "From phone", place: { id: "phone" } });
  sb.db.trips[0].updated_at = new Date(Date.now() + 60000).toISOString();
  const r = await pullTrips(sb, USER);
  assert.equal(r.refreshed, 1);
  assert.deepEqual(getDayActivities(t, firstDay(t)).map((s) => s.name), ["From phone"]);
});

test("unsynced changes here win over the account copy", async () => {
  const sb = fakeSupabase();
  const t = addTrip(tripFields());
  await syncNow(sb, USER);
  sb.db.trips[0].updated_at = new Date(Date.now() + 60000).toISOString();
  saveDayActivities(t, firstDay(t), [stop("local")]);
  await syncNow(sb, USER);
  assert.deepEqual(getDayActivities(t, firstDay(t)).map((s) => s.id), ["local"]);
  assert.deepEqual(sb.db.trip_items.map((i) => i.place_id), ["local"]);
});

test("another account signing in on this browser doesn't take your trips", async () => {
  const sb = fakeSupabase();
  addTrip(tripFields());
  await syncNow(sb, USER);
  updateTrip(getTrips()[0].id, { destination: "Changed, Spain" });
  const r = await syncNow(sb, "someone-else");
  assert.equal(r.pushed, 0);
  assert.equal(sb.db.trips.every((x) => x.owner_id === USER), true);
});

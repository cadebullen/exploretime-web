import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  addTrip, updateTrip, deleteTrip, getTrips, saveDayActivities, saveDayStart,
  saveDayMeta, saveTripData, saveTripActivityProfile, getDayActivities, getTripData,
} from "@/lib/storage";
import { snapshotTrip, applyPull, startSync, signOutAndClear, clearLocalTrips } from "@/lib/sync";
import { resetStorage, tripFields, stop } from "./setup/helpers.mjs";

globalThis.document ??= {
  visibilityState: "visible",
  addEventListener() {},
  removeEventListener() {},
};

beforeEach(resetStorage);

const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));

// Everything in localStorage except sync bookkeeping, for comparisons.
const appKeys = () =>
  Object.fromEntries(
    Object.keys(localStorage)
      .filter((k) => !k.startsWith("sync:"))
      .sort()
      .map((k) => [k, localStorage.getItem(k)]),
  );

// The row shape fetchTrips() gets back for a trip saved with sync_trip().
const rowFromSnapshot = (snap, id = `uuid-${snap.p_trip.legacy_id}`) => ({
  id,
  legacy_id: snap.p_trip.legacy_id,
  destination: snap.p_trip.destination,
  place_id: snap.p_trip.place_id,
  start_date: snap.p_trip.start_date,
  end_date: snap.p_trip.end_date,
  activity_profile: snap.p_trip.activity_profile,
  client: JSON.parse(JSON.stringify(snap.p_trip.client)),
  trip_days: JSON.parse(JSON.stringify(snap.p_days)),
  trip_items: snap.p_items.map(({ day, position, place_id, name, place }) =>
    JSON.parse(JSON.stringify({ day, position, place_id, name, place }))),
  trip_data: JSON.parse(JSON.stringify(snap.p_data)),
});

// A stand-in for the Supabase browser client, backed by a Map per user.
function fakeSupabase(server = new Map()) {
  let listener = null;
  let userId = null;
  const mine = () => {
    if (!server.has(userId)) server.set(userId, new Map());
    return server.get(userId);
  };
  const client = {
    server,
    offline: false,
    rpcCalls: 0,
    auth: {
      onAuthStateChange(fn) {
        listener = fn;
        return { data: { subscription: { unsubscribe() {} } } };
      },
      async signOut() {
        userId = null;
        listener?.("SIGNED_OUT", null);
      },
    },
    signIn(id) {
      userId = id;
      listener?.("SIGNED_IN", { user: { id } });
    },
    async rpc(name, snap) {
      assert.equal(name, "sync_trip");
      client.rpcCalls++;
      if (client.offline) return { error: { message: "offline" } };
      mine().set(snap.p_trip.legacy_id, rowFromSnapshot(snap));
      return { data: "uuid", error: null };
    },
    from(table) {
      assert.equal(table, "trips");
      return {
        delete: () => ({
          eq: async (col, val) => {
            if (client.offline) return { error: { message: "offline" } };
            mine().delete(val);
            return { error: null };
          },
        }),
        select: () => ({
          eq: (col, owner) => ({
            order: async () => ({ data: [...(server.get(owner)?.values() ?? [])], error: null }),
          }),
        }),
      };
    },
  };
  return client;
}

// A trip with a bit of everything saved for it.
function richTrip() {
  const trip = addTrip(tripFields());
  const day = new Date(trip.startDate);
  const key = [day.getFullYear(), String(day.getMonth() + 1).padStart(2, "0"), String(day.getDate()).padStart(2, "0")].join("-");
  saveDayActivities(trip, key, [
    stop("ChIJa", "Morning", { location: { lat: 38.7, lng: -9.1 }, fixedTime: 600 }),
    stop("ChIJb", "Afternoon"),
    stop("ChIJa", "Evening"), // same place twice in a day
  ]);
  saveDayStart(trip, key, { id: "hotel", name: "Hotel", location: { lat: 38.71, lng: -9.14 } });
  saveDayMeta(trip, key, { startTime: 540 });
  saveTripData(trip, "budget", { budget: 500, expenses: [{ amount: 12 }] });
  saveTripData(trip, `today:${key}`, { done: ["ChIJa"], skipped: [] });
  saveTripActivityProfile(trip, { vibe: "chill", interests: ["museums"] });
  return { trip, key };
}

test("a trip survives a round trip through the database unchanged", () => {
  const { trip } = richTrip();
  const before = appKeys();
  const snap = snapshotTrip(trip.id);

  assert.equal(snap.p_items.length, 3);
  assert.deepEqual(snap.p_items.map((i) => i.client_key), ["ChIJa#0", "ChIJb#0", "ChIJa#1"]);
  assert.equal(snap.p_days[0].start_time, 540);

  clearLocalTrips();
  assert.equal(getTrips().length, 0);
  applyPull([rowFromSnapshot(snap)]);
  assert.deepEqual(appKeys(), before);
});

test("pull keeps unpushed local changes and drops trips deleted elsewhere", () => {
  const a = addTrip(tripFields({ city: "Kyoto, Japan" }));
  const b = addTrip(tripFields({ city: "Porto, Portugal" }));
  const remoteA = rowFromSnapshot(snapshotTrip(a.id));
  remoteA.client = { ...remoteA.client, destination: "Kyoto (old)" };
  localStorage.setItem("sync:dirty", JSON.stringify([a.id])); // A edited here, not pushed yet

  applyPull([remoteA]); // B no longer in the account
  const trips = getTrips();
  assert.deepEqual(trips.map((t) => t.destination), ["Kyoto, Japan"]);
  assert.equal(trips.some((t) => t.id === b.id), false);
});

test("bad values can't break a save", () => {
  const trip = addTrip(tripFields());
  saveTripData(trip, "notes", null);
  saveTripData(trip, "bad kind!", { x: 1 });
  saveDayActivities(trip, "not-a-date", [stop("x")]);
  const snap = snapshotTrip(trip.id);
  assert.deepEqual(snap.p_data, []);
  assert.deepEqual(snap.p_items, []);
});

test("first sign-in imports this browser's trips; later edits sync automatically", async () => {
  const { trip } = richTrip();
  const sb = fakeSupabase();
  let synced;
  const stopSync = startSync(sb, { pushDelayMs: 5, onSynced: (r) => (synced = r) });

  // Signed out: nothing is tracked or sent.
  updateTrip(trip.id, { destination: "Lisbon (draft)" });
  assert.equal(localStorage.getItem("sync:dirty"), null);

  sb.signIn("user-1");
  await tick();
  assert.equal(sb.server.get("user-1").size, 1, "imported");
  assert.equal(localStorage.getItem("sync:owner"), "user-1");
  assert.equal(synced.initial, true);

  updateTrip(trip.id, { destination: "Lisbon, Portugal" });
  await tick();
  assert.equal(sb.server.get("user-1").get(trip.id).destination, "Lisbon, Portugal");

  deleteTrip(trip.id);
  await tick();
  assert.equal(sb.server.get("user-1").size, 0, "delete synced");
  stopSync();
});

test("trips appear on a second device", async () => {
  const server = new Map();
  // Device 1 saves a trip.
  const { trip } = richTrip();
  const one = fakeSupabase(server);
  let stopSync = startSync(one, { pushDelayMs: 5 });
  one.signIn("user-1");
  await tick();
  stopSync();
  const device1 = appKeys();

  // Device 2: empty browser, same account.
  resetStorage();
  const two = fakeSupabase(server);
  let synced;
  stopSync = startSync(two, { pushDelayMs: 5, onSynced: (r) => (synced = r) });
  two.signIn("user-1");
  await tick();
  assert.equal(synced.changed, true);
  assert.deepEqual(appKeys(), device1);
  assert.equal(getDayActivities(trip, Object.keys(device1).find((k) => k.startsWith("dayActivities:")).split(":")[2]).length, 3);
  assert.equal(getTripData(trip, "budget", null).budget, 500);
  stopSync();
});

test("another account signing in on this browser doesn't get the first account's trips", async () => {
  const server = new Map();
  addTrip(tripFields({ city: "Kyoto, Japan" }));
  const sb = fakeSupabase(server);
  const stopSync = startSync(sb, { pushDelayMs: 5 });
  sb.signIn("user-1");
  await tick();
  await sb.auth.signOut(); // signed out without clearing (e.g. session expired)

  sb.signIn("user-2");
  await tick();
  assert.equal(getTrips().length, 0);
  assert.equal(server.get("user-2")?.size ?? 0, 0, "user-1's trip not imported into user-2");
  assert.equal(server.get("user-1").size, 1);
  stopSync();
});

test("sign-out saves pending changes, then clears the browser; offline it asks first", async () => {
  const trip = addTrip(tripFields());
  const sb = fakeSupabase();
  const stopSync = startSync(sb, { pushDelayMs: 10_000 }); // never fires in this test
  sb.signIn("user-1");
  await tick();

  updateTrip(trip.id, { destination: "Changed" });
  sb.offline = true;
  assert.deepEqual(await signOutAndClear(sb), { ok: false, unsaved: true });
  assert.equal(getTrips().length, 1, "nothing cleared while changes are unsaved");

  sb.offline = false;
  assert.deepEqual(await signOutAndClear(sb), { ok: true });
  assert.equal(sb.server.get("user-1").get(trip.id).destination, "Changed");
  assert.equal(getTrips().length, 0);
  assert.equal(localStorage.getItem("sync:owner"), null);
  stopSync();
});

test("'Delete all trips' removes them from the account too, even across a page change", async () => {
  const { deleteAllTrips } = await import("@/lib/storage");
  addTrip(tripFields({ city: "Kyoto, Japan" }));
  addTrip(tripFields({ city: "Porto, Portugal" }));
  const server = new Map();
  const sb = fakeSupabase(server);
  let stopSync = startSync(sb, { pushDelayMs: 10_000 });
  sb.signIn("user-1");
  await tick();
  assert.equal(server.get("user-1").size, 2);

  // What the Settings button does, then the page navigates away before the
  // debounced push fires.
  deleteAllTrips();
  const keep = ["exploretime-theme", "tempUnit", "homeCurrency"];
  Object.keys(localStorage)
    .filter((k) => !keep.includes(k) && !k.startsWith("sync:"))
    .forEach((k) => localStorage.removeItem(k));
  stopSync();

  // Next page load signs in again: the queued deletes go out, nothing returns.
  const next = fakeSupabase(server);
  stopSync = startSync(next, { pushDelayMs: 5 });
  next.signIn("user-1");
  await tick();
  assert.equal(server.get("user-1").size, 0);
  assert.equal(getTrips().length, 0);
  stopSync();
});

test("sharing saves the trip right away with its visibility", async () => {
  const { shareTrip } = await import("@/lib/shareTrip");
  const { pushTripNow } = await import("@/lib/sync");
  const trip = addTrip(tripFields());
  const sb = fakeSupabase();
  const stopSync = startSync(sb, { pushDelayMs: 10_000 });
  sb.signIn("user-1");
  await tick();

  const id = await shareTrip(sb, "user-1", trip.id, "public");
  assert.equal(id, "uuid");
  const saved = sb.server.get("user-1").get(trip.id);
  assert.equal(saved.client.visibility, "public");
  assert.equal(localStorage.getItem("sync:dirty"), null, "nothing left to send");

  sb.offline = true;
  await assert.rejects(() => pushTripNow(sb, trip.id), /offline/);
  stopSync();
});

test("visibility goes to the account only when the trip has one", () => {
  const plain = addTrip(tripFields());
  const shared = addTrip({ ...tripFields(), visibility: "followers" });
  const odd = addTrip({ ...tripFields(), visibility: "everyone" });
  assert.equal("visibility" in snapshotTrip(plain.id).p_trip, false);
  assert.equal(snapshotTrip(shared.id).p_trip.visibility, "followers");
  assert.equal("visibility" in snapshotTrip(odd.id).p_trip, false);
});

test("rowToStop fills a stop from columns when there's no saved copy", async () => {
  const { rowToStop } = await import("@/lib/sync");
  assert.deepEqual(rowToStop({ id: "r1", place_id: "ChIJx", name: "Museum", category: "Culture", time_block: "Afternoon", fixed_time: 600, lat: 1, lng: 2, place: {} }), {
    id: "ChIJx", name: "Museum", category: "Culture", timeBlock: "Afternoon", fixedTime: 600, location: { lat: 1, lng: 2 },
  });
  const saved = stop("ChIJa", "Evening", { note: "sunset" });
  assert.deepEqual(rowToStop({ place_id: "ChIJa", name: "x", place: saved }), saved);
});

test("browsers that ran the earlier sync are cleaned up on first run", async () => {
  const mine = addTrip({ ...tripFields(), cloudId: "c1", cloudOwner: "user-1", cloudSyncedAt: "2026-12-10" });
  const theirs = addTrip({ ...tripFields({ city: "Kyoto, Japan" }), cloudId: "c2", cloudOwner: "user-9" });
  localStorage.setItem("cloudDirty", JSON.stringify([mine.id]));
  localStorage.setItem("cloudDeleted", "[]");

  const sb = fakeSupabase();
  const stopSync = startSync(sb, { pushDelayMs: 5 });
  sb.signIn("user-1");
  await tick();

  const trips = getTrips();
  assert.deepEqual(trips.map((t) => t.id), [mine.id], "another account's trip removed");
  assert.equal("cloudId" in trips[0], false);
  assert.equal(localStorage.getItem("cloudDirty"), null);
  const saved = sb.server.get("user-1");
  assert.deepEqual([...saved.keys()], [mine.id], "only this account's trip imported");
  assert.equal("cloudOwner" in saved.get(mine.id).client, false);
  assert.equal(theirs.id in Object.fromEntries(saved), false);
  stopSync();
});

test("status updates for the header and settings", async () => {
  const states = [];
  addTrip(tripFields());
  const sb = fakeSupabase();
  const stopSync = startSync(sb, { pushDelayMs: 5, onStatus: (s) => states.push(s.state) });
  sb.signIn("user-1");
  await tick();
  assert.deepEqual(states, ["syncing", "synced"]);
  sb.offline = true;
  updateTrip(getTrips()[0].id, { destination: "Elsewhere" });
  await tick();
  assert.equal(states.at(-1), "error");
  stopSync();
});

test("a copied trip records where it came from", () => {
  const src = "5b1f3c2a-9d4e-4f6a-8b7c-1d2e3f4a5b6c";
  const copy = addTrip({ ...tripFields(), copiedFrom: src });
  const local = addTrip({ ...tripFields(), copiedFrom: "trip_123" }); // not an account id
  assert.equal(snapshotTrip(copy.id).p_trip.copied_from, src);
  assert.equal("copied_from" in snapshotTrip(local.id).p_trip, false);
});

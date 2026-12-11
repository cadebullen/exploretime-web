import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import {
  addTrip, updateTrip, deleteTrip, deleteAllTrips, getTrips, saveDayActivities, saveDayStart,
  saveDayMeta, saveTripData, saveTripActivityProfile, getDayActivities, getTripData,
} from "@/lib/storage";
import {
  snapshotTrip, startSync, signOutAndClear, pushTripNow, rowToStop, localState, mergeStates,
} from "@/lib/sync";
import { shareTrip } from "@/lib/shareTrip";
import { resetStorage, tripFields, stop } from "./setup/helpers.mjs";
import { FakeServer } from "./setup/fakeAccount.mjs";

globalThis.document ??= { visibilityState: "visible", addEventListener() {}, removeEventListener() {} };

const tick = (ms = 40) => new Promise((r) => setTimeout(r, ms));
const FAST = { pushDelayMs: 5 };

// ── Several browsers in one test process ─────────────────────────────────
// Each device keeps its own localStorage; switchDevice() swaps it in.
let devices = new Map();
let current = "A";
const everything = () => Object.fromEntries(Object.keys(localStorage).map((k) => [k, localStorage.getItem(k)]));
function switchDevice(name) {
  devices.set(current, everything());
  localStorage.clear();
  for (const [k, v] of Object.entries(devices.get(name) ?? {})) localStorage.setItem(k, v);
  current = name;
}

// Every sync started in a test is stopped afterwards, even if it failed.
const running = new Set();
afterEach(async () => {
  running.forEach((stop) => stop());
  running.clear();
  await tick(20);
});

beforeEach(() => {
  resetStorage();
  devices = new Map();
  current = "A";
});

// Everything in localStorage except sync bookkeeping, for comparisons.
const appKeys = () =>
  Object.fromEntries(
    Object.keys(localStorage)
      .filter((k) => !k.startsWith("sync:"))
      .sort()
      .map((k) => [k, parse(localStorage.getItem(k))]),
  );
function parse(v) {
  try {
    return JSON.parse(v);
  } catch {
    return v;
  }
}

const firstDay = (trip) => {
  const d = new Date(trip.startDate);
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
};

// A trip with a bit of everything saved for it.
function richTrip() {
  const trip = addTrip(tripFields());
  const key = firstDay(trip);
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

// Starts sync on the current device, signed in as `user`, and waits for
// the first sync.
async function online(server, user = "user-1", opts = FAST) {
  const sb = server.client();
  const results = [];
  const stop = startSync(sb, { ...opts, onSynced: (r) => results.push(r) });
  running.add(stop);
  sb.signIn(user);
  await tick();
  return { sb, stop, results };
}

const serverTrip = (server, legacyId, user = "user-1") => server.byLegacy(user, legacyId);
const itemNames = (row) => [...row.trip_items].sort((a, b) => a.day.localeCompare(b.day) || a.position - b.position).map((i) => i.place.name);

// ── Basics ───────────────────────────────────────────────────────────────

test("a trip arrives on a second device exactly as saved", async () => {
  const server = new FakeServer();
  richTrip();
  let dev = await online(server);
  dev.stop();
  const device1 = appKeys();

  switchDevice("B");
  dev = await online(server);
  assert.deepEqual(appKeys(), device1);
  assert.equal(dev.results[0].added, 1);
  dev.stop();
});

test("first sign-in imports this browser's trips; then each change is sent on its own", async () => {
  const server = new FakeServer();
  const { trip, key } = richTrip();
  const dev = await online(server);
  assert.ok(serverTrip(server, trip.id), "imported");
  assert.deepEqual(server.calls, ["sync_trip"]);

  // Edit one stop: only that stop is sent, not the whole trip.
  let sent;
  const orig = dev.sb.rpc.bind(dev.sb);
  dev.sb.rpc = async (name, args) => {
    if (name === "apply_trip_changes") sent = args;
    return orig(name, args);
  };
  const stops = getDayActivities(trip, key);
  stops[1] = { ...stops[1], note: "Try the custard tarts" };
  saveDayActivities(trip, key, stops);
  await tick();
  assert.equal(sent.p_items.length, 1);
  assert.equal(sent.p_items[0].place.note, "Try the custard tarts");
  assert.equal(sent.p_trip, null);
  assert.equal(sent.p_data.length, 0);
  assert.equal(server.calls.filter((c) => c === "sync_trip").length, 1, "no whole-trip save after the first");
  dev.stop();
});

test("signed out, nothing is tracked or sent", async () => {
  const server = new FakeServer();
  const sb = server.client();
  const stop = startSync(sb, FAST);
  running.add(stop);
  addTrip(tripFields());
  await tick();
  assert.equal(server.calls.length, 0);
  assert.equal(localStorage.getItem("sync:deleted"), null);
  stop();
});

// ── Two devices editing the same trip ────────────────────────────────────

async function sharedTripOnTwoDevices(server) {
  const { trip, key } = richTrip();
  let dev = await online(server);
  dev.stop();
  switchDevice("B");
  dev = await online(server);
  dev.stop();
  return { trip, key };
}

test("edits to different stops on two devices both survive", async () => {
  const server = new FakeServer();
  const { trip, key } = await sharedTripOnTwoDevices(server);

  // Device A, offline: renames the first stop.
  switchDevice("A");
  const a = getDayActivities(trip, key);
  a[0] = { ...a[0], name: "Castle (sunrise)" };
  saveDayActivities(trip, key, a);

  // Device B, online: adds a note to the second stop and a budget expense.
  switchDevice("B");
  let dev = await online(server);
  const b = getDayActivities(trip, key);
  b[1] = { ...b[1], note: "Cash only" };
  saveDayActivities(trip, key, b);
  saveTripData(trip, "budget", { budget: 500, expenses: [{ amount: 12 }, { amount: 30 }] });
  await tick();
  dev.stop();

  // Device A comes online.
  switchDevice("A");
  dev = await online(server);
  const merged = getDayActivities(trip, key);
  assert.equal(merged[0].name, "Castle (sunrise)");
  assert.equal(merged[1].note, "Cash only");
  assert.equal(getTripData(trip, "budget").expenses.length, 2);
  assert.deepEqual(itemNames(serverTrip(server, trip.id)).slice(0, 2), ["Castle (sunrise)", "Place ChIJb"]);
  assert.equal(serverTrip(server, trip.id).trip_items.find((i) => i.client_key === "ChIJb#0").place.note, "Cash only");
  dev.stop();
});

test("the same stop edited on both: the later sync wins, for that stop only", async () => {
  const server = new FakeServer();
  const { trip, key } = await sharedTripOnTwoDevices(server);

  switchDevice("A"); // offline edit
  let s = getDayActivities(trip, key);
  s[0] = { ...s[0], name: "From A" };
  saveDayActivities(trip, key, s);

  switchDevice("B"); // online edit of the same stop, plus another stop
  let dev = await online(server);
  s = getDayActivities(trip, key);
  s[0] = { ...s[0], name: "From B" };
  s[1] = { ...s[1], name: "Market (B)" };
  saveDayActivities(trip, key, s);
  await tick();
  dev.stop();

  switchDevice("A");
  dev = await online(server);
  const names = getDayActivities(trip, key).map((x) => x.name);
  assert.equal(names[0], "From A"); // A synced last
  assert.equal(names[1], "Market (B)"); // B's other edit kept
  assert.equal(serverTrip(server, trip.id).trip_items.find((i) => i.client_key === "ChIJa#0").place.name, "From A");
  dev.stop();
});

test("a stop deleted on one device but edited on the other keeps the edit", async () => {
  const server = new FakeServer();
  const { trip, key } = await sharedTripOnTwoDevices(server);

  switchDevice("A"); // offline: removes the second stop
  saveDayActivities(trip, key, getDayActivities(trip, key).filter((x) => x.id !== "ChIJb"));

  switchDevice("B");
  let dev = await online(server);
  const s = getDayActivities(trip, key);
  s[1] = { ...s[1], note: "Booked a table" };
  saveDayActivities(trip, key, s);
  await tick();
  dev.stop();

  switchDevice("A");
  dev = await online(server);
  const kept = getDayActivities(trip, key).find((x) => x.id === "ChIJb");
  assert.equal(kept?.note, "Booked a table");
  dev.stop();
});

test("a stop deleted on one device disappears from the other", async () => {
  const server = new FakeServer();
  const { trip, key } = await sharedTripOnTwoDevices(server);

  switchDevice("A");
  let dev = await online(server);
  saveDayActivities(trip, key, getDayActivities(trip, key).filter((x) => x.id !== "ChIJb"));
  await tick();
  dev.stop();

  switchDevice("B");
  dev = await online(server);
  assert.equal(getDayActivities(trip, key).some((x) => x.id === "ChIJb"), false);
  assert.equal(serverTrip(server, trip.id).trip_items.length, 2);
  dev.stop();
});

test("a stop keeps its id in the account when the day is reordered", async () => {
  const server = new FakeServer();
  const { trip, key } = richTrip();
  const dev = await online(server);
  const idOf = (ck) => serverTrip(server, trip.id).trip_items.find((i) => i.client_key === ck).id;
  const before = idOf("ChIJb#0");
  const s = getDayActivities(trip, key);
  saveDayActivities(trip, key, [s[1], s[0], s[2]]);
  await tick();
  assert.equal(idOf("ChIJb#0"), before);
  assert.equal(serverTrip(server, trip.id).trip_items.find((i) => i.client_key === "ChIJb#0").position, 0);
  dev.stop();
});

// ── Live updates ─────────────────────────────────────────────────────────

test("changes made elsewhere show up live", async () => {
  const server = new FakeServer();
  const { trip, key } = richTrip();
  const dev = await online(server, "user-1", { pushDelayMs: 5 });
  let synced = 0;
  const onSynced = () => synced++;
  globalThis.addEventListener?.("exploretime:synced", onSynced);

  // Another device saves a change straight to the account.
  const row = serverTrip(server, trip.id);
  server.applyChanges("user-1", { p_trip_id: row.id, p_data: [{ kind: "checklist", value: { done: { passport: true } } }] });
  await tick(400);
  assert.deepEqual(getTripData(trip, "checklist", null), { done: { passport: true } });
  assert.equal(dev.results.at(-1).changed, true);
  assert.equal(dev.results.at(-1).initial, false);
  assert.equal(getDayActivities(trip, key).length, 3, "the rest untouched");
  dev.stop();
});

test("this browser's own saves coming back don't trigger a reload", async () => {
  const server = new FakeServer();
  const { trip } = richTrip();
  const dev = await online(server);
  const before = dev.results.length;
  updateTrip(trip.id, { destination: "Lisbon, Portugal" });
  await tick(400);
  assert.equal(dev.results.slice(before).some((r) => r.changed), false);
  dev.stop();
});

test("a trip deleted on another device disappears here, live", async () => {
  const server = new FakeServer();
  const { trip } = richTrip();
  const dev = await online(server);
  server.deleteByLegacy("user-1", trip.id);
  await tick(100);
  assert.equal(getTrips().length, 0);
  dev.stop();
});

test("a trip created on another device appears here, live", async () => {
  const server = new FakeServer();
  addTrip(tripFields({ city: "Kyoto, Japan" }));
  const dev = await online(server);
  server.syncTrip("user-1", {
    p_trip: { legacy_id: "trip_other", destination: "Porto", start_date: "2027-04-01", end_date: "2027-04-02", client: { id: "trip_other", destination: "Porto", startDate: "2027-04-01T12:00:00.000Z", endDate: "2027-04-02T12:00:00.000Z" } },
    p_days: [], p_items: [], p_data: [],
  });
  await tick(400);
  assert.deepEqual(getTrips().map((t) => t.destination).sort(), ["Kyoto, Japan", "Porto"]);
  dev.stop();
});

// ── Deleting, signing out, switching accounts ────────────────────────────

test("deleting a trip removes it from the account", async () => {
  const server = new FakeServer();
  const { trip } = richTrip();
  const dev = await online(server);
  deleteTrip(trip.id);
  await tick();
  assert.equal(server.tripsOf("user-1").length, 0);
  dev.stop();
});

test("'Delete all trips' removes them from the account, even across a page change", async () => {
  const server = new FakeServer();
  addTrip(tripFields({ city: "Kyoto, Japan" }));
  addTrip(tripFields({ city: "Porto, Portugal" }));
  let dev = await online(server, "user-1", { pushDelayMs: 10_000 });
  assert.equal(server.tripsOf("user-1").length, 2);

  // What the Settings button does, then the page changes before sending.
  deleteAllTrips();
  const keep = ["exploretime-theme", "tempUnit", "homeCurrency"];
  Object.keys(localStorage).filter((k) => !keep.includes(k) && !k.startsWith("sync:")).forEach((k) => localStorage.removeItem(k));
  dev.stop();

  dev = await online(server);
  assert.equal(server.tripsOf("user-1").length, 0);
  assert.equal(getTrips().length, 0);
  dev.stop();
});

test("another account signing in here doesn't get the first account's trips", async () => {
  const server = new FakeServer();
  addTrip(tripFields({ city: "Kyoto, Japan" }));
  const dev = await online(server);
  await dev.sb.auth.signOut(); // session expired, browser not cleared
  dev.sb.signIn("user-2");
  await tick();
  assert.equal(getTrips().length, 0);
  assert.equal(server.tripsOf("user-2").length, 0);
  assert.equal(server.tripsOf("user-1").length, 1);
  dev.stop();
});

test("sign-out saves pending changes, then clears the browser; offline it asks first", async () => {
  const server = new FakeServer();
  const trip = addTrip(tripFields());
  const dev = await online(server, "user-1", { pushDelayMs: 10_000 });
  updateTrip(trip.id, { destination: "Changed" });
  server.offline = true;
  assert.deepEqual(await signOutAndClear(dev.sb), { ok: false, unsaved: true });
  assert.equal(getTrips().length, 1, "nothing cleared while changes are unsaved");
  server.offline = false;
  assert.deepEqual(await signOutAndClear(dev.sb), { ok: true });
  assert.equal(serverTrip(server, trip.id).destination, "Changed");
  assert.equal(getTrips().length, 0);
  assert.equal(Object.keys(localStorage).some((k) => k.startsWith("sync:")), false);
  dev.stop();
});

test("edits made offline are sent when the connection returns", async () => {
  const server = new FakeServer();
  const { trip, key } = richTrip();
  const dev = await online(server);
  server.offline = true;
  saveTripData(trip, "notes", ["Pack adapter"]);
  saveDayActivities(trip, key, getDayActivities(trip, key).slice(0, 2));
  await tick();
  server.offline = false;
  globalThis.dispatchEvent?.(new Event("online")); // no-op in Node; call sync directly:
  saveTripData(trip, "notes", ["Pack adapter", "Euros"]); // next change flushes everything
  await tick();
  const row = serverTrip(server, trip.id);
  assert.deepEqual(row.trip_data.find((x) => x.kind === "notes").value, ["Pack adapter", "Euros"]);
  assert.equal(row.trip_items.length, 2);
  dev.stop();
});

// ── Moving from earlier versions ─────────────────────────────────────────

test("a browser that synced with the previous version doesn't duplicate trips", async () => {
  const server = new FakeServer();
  const { trip, key } = richTrip();
  // The previous version had saved this trip whole, but left no shadow.
  server.syncTrip("user-1", snapshotTrip(trip.id));
  localStorage.setItem("sync:owner", "user-1");
  localStorage.setItem("sync:dirty", JSON.stringify([trip.id]));
  // ...and this browser edited it since.
  saveTripData(trip, "notes", ["new here"]);
  const dev = await online(server);
  assert.equal(server.tripsOf("user-1").length, 1);
  assert.deepEqual(serverTrip(server, trip.id).trip_data.find((x) => x.kind === "notes").value, ["new here"]);
  assert.equal(getDayActivities(trip, key).length, 3);
  assert.equal(localStorage.getItem("sync:dirty"), null);
  dev.stop();
});

test("stops saved by the oldest version (no client_key) are replaced, not duplicated", async () => {
  const server = new FakeServer();
  const { trip, key } = richTrip();
  server.syncTrip("user-1", snapshotTrip(trip.id));
  const row = serverTrip(server, trip.id);
  row.trip_items.forEach((i) => (i.client_key = null));
  const dev = await online(server);
  assert.equal(getDayActivities(trip, key).length, 3);
  assert.equal(serverTrip(server, trip.id).trip_items.length, 3);
  assert.ok(serverTrip(server, trip.id).trip_items.every((i) => i.client_key));
  dev.stop();
});

test("browsers that ran the first sync version are cleaned up", async () => {
  const server = new FakeServer();
  const mine = addTrip({ ...tripFields(), cloudId: "c1", cloudOwner: "user-1", cloudSyncedAt: "2026-12-10" });
  addTrip({ ...tripFields({ city: "Kyoto, Japan" }), cloudId: "c2", cloudOwner: "user-9" });
  localStorage.setItem("cloudDirty", JSON.stringify([mine.id]));
  const dev = await online(server);
  assert.deepEqual(getTrips().map((t) => t.id), [mine.id], "another account's trip removed");
  assert.equal("cloudId" in getTrips()[0], false);
  assert.equal(localStorage.getItem("cloudDirty"), null);
  assert.deepEqual(server.tripsOf("user-1").map((r) => r.legacy_id), [mine.id]);
  assert.equal("cloudOwner" in serverTrip(server, mine.id).client, false);
  dev.stop();
});

// ── Pieces ───────────────────────────────────────────────────────────────

test("merge rules, entity by entity", () => {
  const base = { trip: { d: 1 }, profile: null, days: {}, items: { a: { n: 1 }, b: { n: 1 }, c: { n: 1 } }, data: { x: 1 } };
  const local = { trip: { d: 2 }, profile: null, days: {}, items: { a: { n: 2 }, b: { n: 1 } }, data: { x: 1, y: 1 } };
  const server = { trip: { d: 1 }, profile: { v: 1 }, days: { "2027-01-01": { meta: null } }, items: { a: { n: 3 }, b: { n: 1 }, c: { n: 5 } }, data: {} };
  const m = mergeStates(base, local, server);
  assert.deepEqual(m.trip, { d: 2 }); // only here
  assert.deepEqual(m.profile, { v: 1 }); // only there
  assert.deepEqual(m.items.a, { n: 2 }); // both: ours
  assert.deepEqual(m.items.c, { n: 5 }); // deleted here, edited there: kept
  assert.equal("x" in m.data, false); // deleted there, unchanged here
  assert.deepEqual(m.data.y, 1); // added here
  assert.ok("2027-01-01" in m.days); // added there
});

test("bad values can't break a save", () => {
  const trip = addTrip(tripFields());
  saveTripData(trip, "notes", null);
  saveTripData(trip, "bad kind!", { x: 1 });
  saveDayActivities(trip, "not-a-date", [stop("x")]);
  const snap = snapshotTrip(trip.id);
  assert.deepEqual(snap.p_data, []);
  assert.deepEqual(snap.p_items, []);
  assert.deepEqual(localState(trip.id).items, {});
});

test("sharing saves the trip right away with its visibility", async () => {
  const server = new FakeServer();
  const trip = addTrip(tripFields());
  const dev = await online(server, "user-1", { pushDelayMs: 10_000 });
  const id = await shareTrip(dev.sb, "user-1", trip.id, "public");
  assert.equal(id, serverTrip(server, trip.id).id);
  assert.equal(serverTrip(server, trip.id).visibility, "public");
  server.offline = true;
  updateTrip(trip.id, { destination: "Elsewhere" });
  await assert.rejects(() => pushTripNow(dev.sb, trip.id));
  dev.stop();
});

test("visibility and copiedFrom go to the account only when valid", () => {
  const src = "5b1f3c2a-9d4e-4f6a-8b7c-1d2e3f4a5b6c";
  const plain = addTrip(tripFields());
  const shared = addTrip({ ...tripFields(), visibility: "followers", copiedFrom: src });
  const odd = addTrip({ ...tripFields(), visibility: "everyone", copiedFrom: "trip_1" });
  assert.equal("visibility" in snapshotTrip(plain.id).p_trip, false);
  assert.equal(snapshotTrip(shared.id).p_trip.visibility, "followers");
  assert.equal(snapshotTrip(shared.id).p_trip.copied_from, src);
  assert.equal("visibility" in snapshotTrip(odd.id).p_trip, false);
  assert.equal("copied_from" in snapshotTrip(odd.id).p_trip, false);
});

test("rowToStop fills a stop from columns when there's no saved copy", () => {
  assert.deepEqual(rowToStop({ id: "r1", place_id: "ChIJx", name: "Museum", category: "Culture", time_block: "Afternoon", fixed_time: 600, lat: 1, lng: 2, place: {} }), {
    id: "ChIJx", name: "Museum", category: "Culture", timeBlock: "Afternoon", fixedTime: 600, location: { lat: 1, lng: 2 },
  });
  const saved = stop("ChIJa", "Evening", { note: "sunset" });
  assert.deepEqual(rowToStop({ place_id: "ChIJa", name: "x", place: saved }), saved);
});

test("status updates for the header and settings", async () => {
  const server = new FakeServer();
  const states = [];
  addTrip(tripFields());
  const sb = server.client();
  const stop = startSync(sb, { ...FAST, onStatus: (s) => states.push(s.state) });
  running.add(stop);
  sb.signIn("user-1");
  await tick();
  assert.deepEqual(states, ["syncing", "synced"]);
  server.offline = true;
  updateTrip(getTrips()[0].id, { destination: "Elsewhere" });
  await tick();
  assert.equal(states.at(-1), "error");
  stop();
});

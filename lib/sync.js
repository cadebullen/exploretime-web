// Keeps the trips in this browser's localStorage in step with Supabase for
// signed-in users.
//
// localStorage stays the copy every page reads and writes (lib/storage.js is
// unchanged for callers). This module:
//   - records which trips changed (lib/storage.js reports every save/delete)
//   - pushes changed trips to Supabase, a whole trip at a time, through the
//     sync_trip database function (one transaction per trip)
//   - pulls the user's trips from Supabase and rewrites the local copy, so
//     trips appear on every device
//   - on the first sign-in in a browser, imports the trips already saved
//     there into the account
//
// Conflicts: last write wins, per trip. Unpushed local changes are never
// overwritten by a pull.

import {
  getTripId,
  getTrips,
  onStorageChange,
  withoutChangeEvents,
  TRIP_DATA_EVENT,
} from "@/lib/storage";

// Fired on window after a pull changed what's in localStorage.
export const SYNCED_EVENT = "exploretime:synced";

const OWNER_KEY = "sync:owner"; // user id whose trips this browser holds
const DIRTY_KEY = "sync:dirty"; // trip ids changed since the last push
const DELETED_KEY = "sync:deleted"; // trip ids deleted since the last push

const PUSH_DELAY_MS = 1500;
const PULL_ON_FOCUS_AFTER_MS = 60_000;

const VISIBILITY = new Set(["private", "followers", "public"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Bookkeeping the earlier sync (lib/cloudSync.js) kept on trips and in
// localStorage. Cleaned up once, and never sent to the account.
const OLD_TRIP_FIELDS = ["cloudId", "cloudOwner", "cloudSyncedAt"];
const OLD_KEYS = ["cloudDirty", "cloudDeleted"];

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const KIND = /^[A-Za-z0-9_:.-]{1,80}$/;
const TIME_BLOCKS = new Set(["Morning", "Afternoon", "Evening"]);

// ── Small helpers ────────────────────────────────────────────────────────

function readJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

const readSet = (key) => new Set(readJSON(key, []));
const writeSet = (key, set) =>
  set.size ? localStorage.setItem(key, JSON.stringify([...set])) : localStorage.removeItem(key);

const text = (v, max) => (typeof v === "string" && v ? v.slice(0, max) : null);
const minutes = (v) => (Number.isInteger(v) && v >= 0 && v <= 1439 ? v : null);
const coord = (v, lim) => (Number.isFinite(v) && Math.abs(v) <= lim ? v : null);

// Local calendar day of an ISO timestamp, like lib/utils.js dayKey().
function localDay(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}

// Every localStorage key holding data for a trip, by type.
function tripKeys(tripId) {
  const keys = { activities: [], starts: [], metas: [], data: [], profile: null };
  for (const key of Object.keys(localStorage)) {
    if (key === `tripActivityProfile:${tripId}`) keys.profile = key;
    else if (key.startsWith(`dayActivities:${tripId}:`)) keys.activities.push(key);
    else if (key.startsWith(`dayStart:${tripId}:`)) keys.starts.push(key);
    else if (key.startsWith(`dayMeta:${tripId}:`)) keys.metas.push(key);
    else if (key.startsWith(`tripData:${tripId}:`)) keys.data.push(key);
  }
  return keys;
}

const lastPart = (key, prefix) => key.slice(prefix.length);

// ── Local copy → database rows ───────────────────────────────────────────

// Everything saved for one trip, shaped for sync_trip(). Null if the trip
// isn't in this browser.
export function snapshotTrip(tripId) {
  const trip = getTrips().find((t) => getTripId(t) === tripId);
  if (!trip) return null;
  const keys = tripKeys(tripId);

  let start = localDay(trip.startDate);
  let end = localDay(trip.endDate) ?? start;
  if (!start) return null; // can't be stored without dates
  if (end < start) end = start;

  const days = new Map();
  const dayRow = (day) => {
    if (!days.has(day)) days.set(day, { day, start_place: null, start_time: null, meta: null });
    return days.get(day);
  };
  for (const key of keys.starts) {
    const day = lastPart(key, `dayStart:${tripId}:`);
    if (DAY.test(day)) dayRow(day).start_place = readJSON(key, null);
  }
  for (const key of keys.metas) {
    const day = lastPart(key, `dayMeta:${tripId}:`);
    if (!DAY.test(day)) continue;
    const meta = readJSON(key, null);
    dayRow(day).meta = meta;
    dayRow(day).start_time = minutes(meta?.startTime);
  }

  const items = [];
  for (const key of keys.activities) {
    const day = lastPart(key, `dayActivities:${tripId}:`);
    const list = readJSON(key, []);
    if (!DAY.test(day) || !Array.isArray(list)) continue;
    const seen = new Map();
    list.forEach((a, position) => {
      if (!a || typeof a !== "object") return;
      const base = text(String(a.id ?? a.name ?? "stop"), 300);
      const n = seen.get(base) ?? 0;
      seen.set(base, n + 1);
      items.push({
        day,
        client_key: `${base}#${n}`,
        position,
        place_id: typeof a.id === "string" ? text(a.id, 300) : null,
        name: text(a.name, 200) ?? "Untitled stop",
        category: text(a.category, 40),
        interest: text(a.interest, 40),
        time_block: TIME_BLOCKS.has(a.timeBlock) ? a.timeBlock : null,
        fixed_time: minutes(a.fixedTime),
        lat: coord(a.location?.lat, 90),
        lng: coord(a.location?.lng, 180),
        place: a,
      });
    });
  }

  const data = [];
  for (const key of keys.data) {
    const kind = lastPart(key, `tripData:${tripId}:`);
    if (!KIND.test(kind)) continue;
    const value = readJSON(key, undefined);
    if (value !== undefined && value !== null) data.push({ kind, value });
  }

  const client = { ...trip };
  OLD_TRIP_FIELDS.forEach((f) => delete client[f]);

  return {
    p_trip: {
      legacy_id: tripId,
      destination: text(trip.destination, 200) ?? "Trip",
      place_id: text(trip.placeId, 300),
      start_date: start,
      end_date: end,
      // Set by the Share dialog; left out (unchanged in the account) if not.
      ...(VISIBILITY.has(trip.visibility) ? { visibility: trip.visibility } : {}),
      // Set when copied from someone's shared trip (lib/copyTrip.js); counts
      // toward that trip's copies on Top trips.
      ...(UUID.test(trip.copiedFrom ?? "") ? { copied_from: trip.copiedFrom } : {}),
      activity_profile: keys.profile ? readJSON(keys.profile, null) : null,
      client,
    },
    p_days: [...days.values()],
    p_items: items,
    p_data: data,
  };
}

// ── Database rows → local copy ───────────────────────────────────────────

// A local stop from a trip_items row (also used to copy someone's shared
// trip, lib/copyTrip.js). `place` holds the stop exactly as it was saved;
// the columns fill in for rows written some other way.
export function rowToStop(row) {
  const stop = row.place && typeof row.place === "object" ? { ...row.place } : {};
  stop.id ??= row.place_id ?? row.id;
  stop.name ??= row.name;
  if (stop.category == null && row.category) stop.category = row.category;
  stop.timeBlock ??= row.time_block ?? "Morning";
  if (stop.fixedTime == null && row.fixed_time != null) stop.fixedTime = row.fixed_time;
  if (!stop.location && row.lat != null && row.lng != null) {
    stop.location = { lat: row.lat, lng: row.lng };
  }
  return stop;
}

// The local trip object for a database row.
function tripFromRow(row) {
  const id = row.legacy_id ?? row.id;
  const base = row.client && typeof row.client === "object"
    ? row.client
    : {
        destination: row.destination,
        placeId: row.place_id,
        startDate: new Date(`${row.start_date}T12:00:00`).toISOString(),
        endDate: new Date(`${row.end_date}T12:00:00`).toISOString(),
      };
  return { ...base, id };
}

function removeTripKeys(tripId) {
  const k = tripKeys(tripId);
  [...k.activities, ...k.starts, ...k.metas, ...k.data, k.profile]
    .filter(Boolean)
    .forEach((key) => localStorage.removeItem(key));
}

function writeTripRows(row) {
  const id = row.legacy_id ?? row.id;
  if (row.activity_profile) {
    localStorage.setItem(`tripActivityProfile:${id}`, JSON.stringify(row.activity_profile));
  }
  for (const d of row.trip_days ?? []) {
    if (d.start_place) localStorage.setItem(`dayStart:${id}:${d.day}`, JSON.stringify(d.start_place));
    const meta = d.meta ?? (d.start_time !== null ? { startTime: d.start_time } : null);
    if (meta) localStorage.setItem(`dayMeta:${id}:${d.day}`, JSON.stringify(meta));
  }
  const byDay = new Map();
  for (const item of row.trip_items ?? []) {
    if (!byDay.has(item.day)) byDay.set(item.day, []);
    byDay.get(item.day).push(item);
  }
  for (const [day, list] of byDay) {
    const activities = list
      .sort((a, b) => a.position - b.position)
      .map((i) => (i.place && Object.keys(i.place).length ? i.place : { id: i.place_id, name: i.name }));
    localStorage.setItem(`dayActivities:${id}:${day}`, JSON.stringify(activities));
  }
  for (const x of row.trip_data ?? []) {
    localStorage.setItem(`tripData:${id}:${x.kind}`, JSON.stringify(x.value));
  }
}

// Replaces the local copy with the user's trips from the database, keeping
// trips with unpushed changes as they are.
// Returns { changed, added }: whether anything in localStorage changed, and
// how many trips weren't in this browser before.
export function applyPull(rows) {
  const dirty = readSet(DIRTY_KEY);
  const deleted = readSet(DELETED_KEY);
  const fingerprint = () =>
    JSON.stringify(
      Object.keys(localStorage)
        .filter((k) => !k.startsWith("sync:"))
        .sort()
        .map((k) => [k, localStorage.getItem(k)]),
    );
  const before = fingerprint();

  let added = 0;
  withoutChangeEvents(() => {
    const local = getTrips();
    const keep = local.filter((t) => dirty.has(getTripId(t)));
    const keepIds = new Set(keep.map(getTripId));

    // Trips not kept are replaced (or removed: deleted on another device).
    for (const t of local) {
      if (!keepIds.has(getTripId(t))) removeTripKeys(getTripId(t));
    }
    const pulled = [];
    for (const row of rows) {
      const id = row.legacy_id ?? row.id;
      if (keepIds.has(id) || deleted.has(id)) continue;
      writeTripRows(row);
      pulled.push(tripFromRow(row));
      if (!local.some((t) => getTripId(t) === id)) added++;
    }

    // Same order as before for trips that were already here, new ones last.
    const order = new Map(local.map((t, i) => [getTripId(t), i]));
    const trips = [...keep, ...pulled].sort(
      (a, b) => (order.get(getTripId(a)) ?? 1e9) - (order.get(getTripId(b)) ?? 1e9),
    );

    if (trips.length) {
      localStorage.setItem("trips", JSON.stringify(trips));
      localStorage.setItem("onboardingComplete", "true");
    } else {
      localStorage.removeItem("trips");
      localStorage.removeItem("onboardingComplete");
    }
    const active = localStorage.getItem("activeTripId");
    if (!trips.some((t) => t.id === active)) {
      if (trips.length) localStorage.setItem("activeTripId", trips[0].id);
      else localStorage.removeItem("activeTripId");
    }
  });

  return { changed: fingerprint() !== before, added };
}

// ── Talking to Supabase ──────────────────────────────────────────────────

// Sends every changed and deleted trip. Trips that fail stay queued.
export async function push(supabase) {
  const deleted = readSet(DELETED_KEY);
  for (const id of [...deleted]) {
    const { error } = await supabase.from("trips").delete().eq("legacy_id", id);
    if (error) console.error("[sync] delete", id, error.message);
    else deleted.delete(id);
  }
  writeSet(DELETED_KEY, deleted);

  const dirty = readSet(DIRTY_KEY);
  for (const id of [...dirty]) {
    const snap = snapshotTrip(id);
    if (!snap) {
      dirty.delete(id); // gone from this browser; a delete is queued if needed
      continue;
    }
    const { error } = await supabase.rpc("sync_trip", snap);
    if (error) console.error("[sync] save", id, error.message);
    else dirty.delete(id);
  }
  writeSet(DIRTY_KEY, dirty);
  return dirty.size === 0 && deleted.size === 0;
}

// Saves one trip right away (e.g. before sharing it) and returns its id in
// the account. Throws if it can't be saved.
export async function pushTripNow(supabase, tripId) {
  const snap = snapshotTrip(tripId);
  if (!snap) throw new Error("Trip not found in this browser");
  const { data, error } = await supabase.rpc("sync_trip", snap);
  if (error) throw new Error(error.message);
  const dirty = readSet(DIRTY_KEY);
  dirty.delete(tripId);
  writeSet(DIRTY_KEY, dirty);
  return data;
}

// Fetches all of the user's trips with everything saved for them.
export async function fetchTrips(supabase, userId) {
  const { data, error } = await supabase
    .from("trips")
    .select(
      "id, legacy_id, destination, place_id, start_date, end_date, activity_profile, client, " +
        "trip_days(day, start_place, start_time, meta), " +
        "trip_items(day, position, place_id, name, place), " +
        "trip_data(kind, value)",
    )
    .eq("owner_id", userId)
    .order("created_at");
  if (error) throw new Error(error.message);
  return data ?? [];
}

// ── Change tracking ──────────────────────────────────────────────────────

function markChanged(tripId, { deleted }) {
  const dirty = readSet(DIRTY_KEY);
  const gone = readSet(DELETED_KEY);
  if (deleted) {
    dirty.delete(tripId);
    gone.add(tripId);
  } else {
    gone.delete(tripId);
    dirty.add(tripId);
  }
  writeSet(DIRTY_KEY, dirty);
  writeSet(DELETED_KEY, gone);
}

// Removes every trip and sync record from this browser (sign-out, or
// another account signing in). Doesn't touch Supabase.
export function clearLocalTrips() {
  withoutChangeEvents(() => {
    for (const t of getTrips()) removeTripKeys(getTripId(t));
    ["trips", "activeTripId", "currentTrip", "onboardingComplete", OWNER_KEY, DIRTY_KEY, DELETED_KEY]
      .forEach((k) => localStorage.removeItem(k));
  });
}

// Drops the earlier sync's bookkeeping (lib/cloudSync.js) from this
// browser. Trips it marked as another account's are removed: they belong
// to whoever signed in before, and are in that account already.
function cleanUpOldSync(userId) {
  OLD_KEYS.forEach((k) => localStorage.removeItem(k));
  const trips = getTrips();
  if (!trips.some((t) => OLD_TRIP_FIELDS.some((f) => f in t))) return;
  withoutChangeEvents(() => {
    const keep = [];
    for (const t of trips) {
      if (t.cloudOwner && t.cloudOwner !== userId) {
        removeTripKeys(getTripId(t));
        continue;
      }
      const clean = { ...t };
      OLD_TRIP_FIELDS.forEach((f) => delete clean[f]);
      keep.push(clean);
    }
    localStorage.setItem("trips", JSON.stringify(keep));
  });
}

// ── The running sync ─────────────────────────────────────────────────────

// Starts syncing for whoever is signed in with `supabase` (a browser
// client), and follows sign-in / sign-out. Returns a stop function.
//   onSynced({ changed, added, initial }) runs after each pull.
//   onStatus({ state: "syncing" | "synced" | "error", error? }) reports
//   progress, e.g. for a "saved to your account" line.
//   pushDelayMs: how long to wait after a change before sending (batches
//   quick edits together).
export function startSync(supabase, { onSynced, onStatus, pushDelayMs = PUSH_DELAY_MS } = {}) {
  let userId = null;
  let timer = null;
  let running = Promise.resolve();
  let lastPull = 0;
  let initialDone = false;

  // Changes are recorded whether or not anyone is signed in, so edits made
  // while a session lapsed still reach the account later.
  const unsubscribe = onStorageChange((tripId, info) => {
    if (!localStorage.getItem(OWNER_KEY) && !userId) return; // signed-out browser
    markChanged(tripId, info);
    if (userId) schedulePush();
  });

  const status = (state, extra = {}) => onStatus?.({ state, ...extra });
  const queue = (fn) =>
    (running = running.then(fn).catch((err) => {
      console.error("[sync]", err);
      status("error", { error: err?.message ?? "Couldn't sync" });
    }));

  function schedulePush() {
    clearTimeout(timer);
    timer = setTimeout(
      () =>
        queue(async () => {
          status("syncing");
          const ok = await push(supabase);
          if (ok) status("synced", { changed: false, added: 0 });
          else status("error", { error: "Some changes couldn't be saved yet" });
        }),
      pushDelayMs,
    );
  }

  function fullSync() {
    return queue(async () => {
      if (!userId) return;
      status("syncing");
      cleanUpOldSync(userId);
      const owner = localStorage.getItem(OWNER_KEY);
      if (owner && owner !== userId) {
        // This browser holds another account's trips: drop them.
        clearLocalTrips();
      }
      if (!localStorage.getItem(OWNER_KEY)) {
        // First sign-in here: import the trips already in this browser.
        const dirty = readSet(DIRTY_KEY);
        getTrips().forEach((t) => dirty.add(getTripId(t)));
        writeSet(DIRTY_KEY, dirty);
      }
      await push(supabase);
      const rows = await fetchTrips(supabase, userId);
      const { changed, added } = applyPull(rows);
      localStorage.setItem(OWNER_KEY, userId);
      lastPull = Date.now();
      const initial = !initialDone;
      initialDone = true;
      if (changed) {
        window.dispatchEvent?.(new Event(TRIP_DATA_EVENT));
        window.dispatchEvent?.(new CustomEvent(SYNCED_EVENT, { detail: { initial } }));
      }
      onSynced?.({ changed, added, initial });
      status("synced", { changed, added });
    });
  }

  function onFocus() {
    if (document.visibilityState === "visible" && userId && Date.now() - lastPull > PULL_ON_FOCUS_AFTER_MS) {
      fullSync();
    }
  }

  const { data: authSub } = supabase.auth.onAuthStateChange((event, session) => {
    const next = session?.user?.id ?? null;
    if (next === userId) return;
    userId = next;
    // Supabase advises not awaiting other calls inside this callback.
    if (userId) setTimeout(fullSync, 0);
  });
  const onOnline = () => userId && fullSync();
  document.addEventListener("visibilitychange", onFocus);
  window.addEventListener?.("online", onOnline);

  return () => {
    clearTimeout(timer);
    unsubscribe();
    authSub?.subscription?.unsubscribe();
    document.removeEventListener("visibilitychange", onFocus);
    window.removeEventListener?.("online", onOnline);
  };
}

// Sends any unsaved changes, signs out, and clears this browser's copy so
// the next person on this device doesn't see the trips.
// If some changes couldn't be sent (e.g. offline), nothing happens and it
// returns { ok: false, unsaved: true }; show a warning and call again with
// { force: true } to sign out anyway and lose them.
export async function signOutAndClear(supabase, { force = false } = {}) {
  let saved = false;
  try {
    saved = await push(supabase);
  } catch (err) {
    console.error("[sync] final push", err);
  }
  if (!saved && !force) return { ok: false, unsaved: true };
  await supabase.auth.signOut();
  clearLocalTrips();
  return { ok: true };
}

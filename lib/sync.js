// Keeps the trips in this browser in step with the signed-in user's account
// (Supabase), change by change, and live across devices.
//
// The account is the source of truth for signed-in users. localStorage is a
// fast local copy: pages read and write it instantly (lib/storage.js is
// unchanged for callers), and this module sends each change to the account
// and brings changes made elsewhere back in.
//
// How it stays correct with several devices (and, later, several people):
//
//   - For each trip we keep a "shadow": the state this browser and the
//     account last agreed on.
//   - To send changes, we compare the local copy with the shadow and send
//     only what's different, one stop / day / piece of trip data at a time
//     (apply_trip_changes). Nothing else on the trip is overwritten.
//   - To take in changes, we do a three-way merge per stop / day / piece of
//     data: shadow (base) vs. local vs. account. If only one side changed
//     it, that side wins. If both changed the same stop, the local edit
//     wins and is sent next; a stop deleted on one side but edited on the
//     other keeps the edit.
//   - Supabase Realtime tells us within a second when one of our trips
//     changes in the account; we fetch that trip and merge it.
//
// Shared trips (lib/tripSharing.js): trips other people shared with you
// sync too, stored here as "shared_<account id>". Editors' changes are sent
// like the owner's; viewers and suggesters always take the account's copy.
// Removing a shared trip from your trips means leaving it.
//
// Signed out: the browser copy is all there is. On the first sign-in in a
// browser, its trips are imported into the account.

import {
  DELETED_KEY,
  OWNER_KEY,
  getTripId,
  getTrips,
  onStorageChange,
  withoutChangeEvents,
  TRIP_DATA_EVENT,
} from "@/lib/storage";
import { newChannel } from "@/lib/supabase/channel";

// Fired on window after changes from the account were written locally.
export const SYNCED_EVENT = "exploretime:synced";
// Dispatch on window (or call requestSync()) to sync right away, e.g. after
// accepting an invite.
export const SYNC_NOW_EVENT = "exploretime:sync-now";

export function requestSync() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(SYNC_NOW_EVENT));
}

// Trips shared with you are kept under "shared_<account id>".
const SHARED = "shared_";
export const isSharedTripId = (id) => typeof id === "string" && id.startsWith(SHARED);
// Fields only this browser keeps on a shared trip: never sent to the account.
const LOCAL_ONLY_FIELDS = ["sharedRole", "accountId"];

// Also: OWNER_KEY, the user id whose trips this browser holds, and
// DELETED_KEY, trip ids deleted here and not yet sent (lib/storage.js).
const SHADOW_PREFIX = "sync:shadow:"; // + trip id: last agreed state

const PUSH_DELAY_MS = 1200;
const REMOTE_DELAY_MS = 300;
const PULL_ON_FOCUS_AFTER_MS = 60_000;

const VISIBILITY = new Set(["private", "followers", "public"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Bookkeeping earlier sync versions kept in this browser. Cleaned up once.
const OLD_TRIP_FIELDS = ["cloudId", "cloudOwner", "cloudSyncedAt"];
const OLD_KEYS = ["cloudDirty", "cloudDeleted", "sync:dirty"];

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const KIND = /^[A-Za-z0-9_:.-]{1,80}$/;
const TIME_BLOCKS = new Set(["Morning", "Afternoon", "Evening"]);

const TRIP_SELECT =
  "id, owner_id, legacy_id, updated_at, destination, place_id, start_date, end_date, visibility, " +
  "activity_profile, client, copied_from, " +
  "trip_days(day, start_place, start_time, meta), " +
  "trip_items(id, day, client_key, position, place_id, name, category, interest, " +
  "time_block, fixed_time, lat, lng, place, trip_item_private(fields)), " +
  "trip_data(kind, value), " +
  "trip_members(user_id, role)";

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

// JSON with sorted keys, so values that came back from the database (which
// reorders object keys) compare equal to the local copy. undefined = absent.
function canon(v) {
  if (v === undefined) return "~";
  if (v === null || typeof v !== "object") return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(canon).join(",")}]`;
  return `{${Object.keys(v)
    .filter((k) => v[k] !== undefined)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${canon(v[k])}`)
    .join(",")}}`;
}
const same = (a, b) => canon(a) === canon(b);
const sameTime = (a, b) => Boolean(a && b) && Date.parse(a) === Date.parse(b);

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

const getShadow = (tripId) => readJSON(SHADOW_PREFIX + tripId, null);
const setShadow = (tripId, state) => localStorage.setItem(SHADOW_PREFIX + tripId, JSON.stringify(state));
const dropShadow = (tripId) => localStorage.removeItem(SHADOW_PREFIX + tripId);

// ── Rows for the database ────────────────────────────────────────────────

// The trips-row fields for a local trip object (null without valid dates).
function tripRow(trip) {
  const client = { ...trip };
  OLD_TRIP_FIELDS.forEach((f) => delete client[f]);
  LOCAL_ONLY_FIELDS.forEach((f) => delete client[f]);
  // A shared trip's local id ("shared_…") means nothing to the owner.
  if (isSharedTripId(client.id)) delete client.id;
  let start = localDay(trip.startDate);
  let end = localDay(trip.endDate) ?? start;
  if (!start) return null;
  if (end < start) end = start;
  return {
    destination: text(trip.destination, 200) ?? "Trip",
    place_id: text(trip.placeId, 300),
    start_date: start,
    end_date: end,
    // Set by the Share dialog; left out (unchanged in the account) if not.
    ...(VISIBILITY.has(trip.visibility) ? { visibility: trip.visibility } : {}),
    // Set when copied from someone's shared trip (lib/copyTrip.js); counts
    // toward that trip's copies on Top trips.
    ...(UUID.test(trip.copiedFrom ?? "") ? { copied_from: trip.copiedFrom } : {}),
    client,
  };
}

// A trip_items row for a local stop.
function itemRow(day, clientKey, position, a) {
  return {
    day,
    client_key: clientKey,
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
  };
}

const dayRow = (day, v) => ({
  day,
  start_place: v.start_place ?? null,
  start_time: minutes(v.meta?.startTime),
  meta: v.meta ?? null,
});

// Everything saved for one trip, shaped for sync_trip(). Null if the trip
// isn't in this browser or has no dates.
export function snapshotTrip(tripId) {
  const trip = getTrips().find((t) => getTripId(t) === tripId);
  if (!trip) return null;
  const row = tripRow(trip);
  if (!row) return null;
  const keys = tripKeys(tripId);

  const days = new Map();
  const dayEntry = (day) => {
    if (!days.has(day)) days.set(day, { start_place: null, meta: null });
    return days.get(day);
  };
  for (const key of keys.starts) {
    const day = lastPart(key, `dayStart:${tripId}:`);
    if (DAY.test(day)) dayEntry(day).start_place = readJSON(key, null);
  }
  for (const key of keys.metas) {
    const day = lastPart(key, `dayMeta:${tripId}:`);
    if (DAY.test(day)) dayEntry(day).meta = readJSON(key, null);
  }

  const items = [];
  for (const key of keys.activities) {
    const day = lastPart(key, `dayActivities:${tripId}:`);
    const list = readJSON(key, []);
    if (!DAY.test(day) || !Array.isArray(list)) continue;
    // Each stop's key: its place id plus how many times that place already
    // appears that day ("ChIJ…#0"), so it stays the same row (and keeps its
    // reviews) when the day is reordered or edited.
    const seen = new Map();
    list.forEach((a, position) => {
      if (!a || typeof a !== "object") return;
      const base = text(String(a.id ?? a.name ?? "stop"), 300);
      const n = seen.get(base) ?? 0;
      seen.set(base, n + 1);
      items.push(itemRow(day, `${base}#${n}`, position, a));
    });
  }

  const data = [];
  for (const key of keys.data) {
    const kind = lastPart(key, `tripData:${tripId}:`);
    if (!KIND.test(kind)) continue;
    const value = readJSON(key, undefined);
    if (value !== undefined && value !== null) data.push({ kind, value });
  }

  return {
    p_trip: {
      legacy_id: tripId,
      ...row,
      activity_profile: keys.profile ? readJSON(keys.profile, null) : null,
    },
    p_days: [...days].map(([day, v]) => dayRow(day, v)),
    p_items: items,
    p_data: data,
  };
}

// ── One shape for comparing: local copy, shadow and account ──────────────
// { trip, profile, days: { day: { start_place, meta } },
//   items: { "day|client_key": { day, client_key, position, place } },
//   data: { kind: value } }
// plus, for the shadow and account: id, updatedAt, ids ({ itemKey: row id }).

const itemKey = (day, clientKey) => `${day}|${clientKey}`;
const itemValue = (i) => ({ day: i.day, client_key: i.client_key, position: i.position, place: i.place });

export function localState(tripId) {
  const snap = snapshotTrip(tripId);
  if (!snap) return null;
  // The trip as stored here (with its local id and, for a shared trip, its
  // role), not the trimmed copy that gets sent: that's what the account's
  // copy (tripFromRow) is compared against.
  const trip = { ...getTrips().find((t) => getTripId(t) === tripId) };
  OLD_TRIP_FIELDS.forEach((f) => delete trip[f]);
  return {
    trip,
    profile: snap.p_trip.activity_profile ?? null,
    days: Object.fromEntries(snap.p_days.map((d) => [d.day, { start_place: d.start_place, meta: d.meta }])),
    items: Object.fromEntries(snap.p_items.map((i) => [itemKey(i.day, i.client_key), itemValue(i)])),
    data: Object.fromEntries(snap.p_data.map((x) => [x.kind, x.value])),
  };
}

// The local trip object for a database row.
function tripFromRow(row) {
  const id = row._localId ?? row.legacy_id ?? row.id;
  const base = row.client && typeof row.client === "object"
    ? row.client
    : {
        destination: row.destination,
        placeId: row.place_id,
        startDate: new Date(`${row.start_date}T12:00:00`).toISOString(),
        endDate: new Date(`${row.end_date}T12:00:00`).toISOString(),
      };
  const trip = { ...base, id };
  LOCAL_ONLY_FIELDS.forEach((f) => delete trip[f]);
  if (row._role) Object.assign(trip, { sharedRole: row._role, accountId: row.id });
  return trip;
}

// Tags a trips row with this browser's id for it and, for a trip shared
// with you, your role. Null if it's neither yours nor shared with you.
function annotate(row, userId) {
  if (!row) return null;
  if (row.owner_id === userId) return { ...row, _localId: row.legacy_id ?? row.id, _role: null };
  const role = (row.trip_members ?? []).find((m) => m.user_id === userId)?.role;
  if (!role) return null;
  return { ...row, _localId: SHARED + row.id, _role: role };
}

// Your role on a trip in this browser: "owner", or "editor" / "suggester" /
// "viewer" for a trip shared with you.
export function roleOf(trip) {
  return trip && isSharedTripId(trip.id) ? (trip.sharedRole ?? "viewer") : "owner";
}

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

export function serverState(row) {
  const items = {};
  const ids = {};
  for (const i of row.trip_items ?? []) {
    // Rows saved by an older version have no client_key: give them a key no
    // local stop can have, so a merge treats them as replaced.
    const ck = i.client_key ?? `legacy:${i.id}`;
    const key = itemKey(i.day, ck);
    const hasPlace = i.place && typeof i.place === "object" && Object.keys(i.place).length;
    // Notes and booking details come from a table only people on the trip
    // can read; the database splits them off `place` when a stop is saved.
    const place = { ...(hasPlace ? i.place : rowToStop(i)), ...i.trip_item_private?.fields };
    items[key] = { day: i.day, client_key: ck, position: i.position, place };
    ids[key] = i.id;
  }
  return {
    id: row.id,
    updatedAt: row.updated_at,
    trip: tripFromRow(row),
    profile: row.activity_profile ?? null,
    days: Object.fromEntries(
      (row.trip_days ?? []).map((d) => [
        d.day,
        { start_place: d.start_place ?? null, meta: d.meta ?? (d.start_time != null ? { startTime: d.start_time } : null) },
      ]),
    ),
    items,
    ids,
    data: Object.fromEntries((row.trip_data ?? []).map((x) => [x.kind, x.value])),
  };
}

// ── Three-way merge ──────────────────────────────────────────────────────

// One entity (a stop, a day, a piece of data, the trip, its style).
// undefined means absent (deleted, or never there).
function mergeOne(base, local, server) {
  if (same(local, base)) return server; // unchanged here: take the account's
  if (same(server, base)) return local; // unchanged there: keep ours
  if (local === undefined) return server; // deleted here, edited there: keep the edit
  return local; // both edited: ours wins, and is sent next
}

function mergeMap(base = {}, local = {}, server = {}) {
  const out = {};
  for (const k of new Set([...Object.keys(base), ...Object.keys(local), ...Object.keys(server)])) {
    const v = mergeOne(base[k], local[k], server[k]);
    if (v !== undefined) out[k] = v;
  }
  return out;
}

export function mergeStates(base, local, server) {
  return {
    trip: mergeOne(base.trip, local.trip, server.trip) ?? local.trip ?? server.trip,
    profile: mergeOne(base.profile ?? null, local.profile ?? null, server.profile ?? null) ?? null,
    days: mergeMap(base.days, local.days, server.days),
    items: mergeMap(base.items, local.items, server.items),
    data: mergeMap(base.data, local.data, server.data),
  };
}

// What to send so the account (`from`, with ids) becomes `to`.
// Returns null when nothing differs.
export function diffStates(from, to) {
  const ch = {
    p_trip: null,
    p_profile: null,
    p_profile_set: false,
    p_days: [],
    p_day_deletes: [],
    p_items: [],
    p_item_deletes: [],
    p_data: [],
    p_data_deletes: [],
  };
  let any = false;

  if (!same(from.trip, to.trip)) {
    const row = tripRow(to.trip);
    if (row) {
      ch.p_trip = row;
      any = true;
    }
  }
  if (!same(from.profile ?? null, to.profile ?? null)) {
    ch.p_profile = to.profile ?? null;
    ch.p_profile_set = true;
    any = true;
  }
  for (const [day, v] of Object.entries(to.days ?? {})) {
    if (!same(from.days?.[day], v)) ch.p_days.push(dayRow(day, v));
  }
  for (const day of Object.keys(from.days ?? {})) {
    if (!(day in (to.days ?? {}))) ch.p_day_deletes.push(day);
  }
  for (const [k, v] of Object.entries(to.items ?? {})) {
    if (!same(from.items?.[k], v)) ch.p_items.push(itemRow(v.day, v.client_key, v.position, v.place));
  }
  for (const k of Object.keys(from.items ?? {})) {
    if (!(k in (to.items ?? {})) && from.ids?.[k]) ch.p_item_deletes.push(from.ids[k]);
  }
  for (const [kind, v] of Object.entries(to.data ?? {})) {
    if (!same(from.data?.[kind], v)) ch.p_data.push({ kind, value: v });
  }
  for (const kind of Object.keys(from.data ?? {})) {
    if (!(kind in (to.data ?? {}))) ch.p_data_deletes.push(kind);
  }
  any ||= ch.p_days.length + ch.p_day_deletes.length + ch.p_items.length +
    ch.p_item_deletes.length + ch.p_data.length + ch.p_data_deletes.length > 0;
  return any ? ch : null;
}

// ── Writing the local copy ───────────────────────────────────────────────

function removeTripKeys(tripId) {
  const k = tripKeys(tripId);
  [...k.activities, ...k.starts, ...k.metas, ...k.data, k.profile]
    .filter(Boolean)
    .forEach((key) => localStorage.removeItem(key));
}

function writeTrips(trips) {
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
}

// Replaces this browser's copy of one trip with `state`.
function writeLocal(tripId, state) {
  withoutChangeEvents(() => {
    removeTripKeys(tripId);
    if (state.profile != null) {
      localStorage.setItem(`tripActivityProfile:${tripId}`, JSON.stringify(state.profile));
    }
    for (const [day, v] of Object.entries(state.days ?? {})) {
      if (v.start_place) localStorage.setItem(`dayStart:${tripId}:${day}`, JSON.stringify(v.start_place));
      if (v.meta) localStorage.setItem(`dayMeta:${tripId}:${day}`, JSON.stringify(v.meta));
    }
    const byDay = new Map();
    for (const it of Object.values(state.items ?? {})) {
      if (!byDay.has(it.day)) byDay.set(it.day, []);
      byDay.get(it.day).push(it);
    }
    for (const [day, list] of byDay) {
      list.sort((a, b) => a.position - b.position || a.client_key.localeCompare(b.client_key));
      localStorage.setItem(`dayActivities:${tripId}:${day}`, JSON.stringify(list.map((i) => i.place)));
    }
    for (const [kind, value] of Object.entries(state.data ?? {})) {
      localStorage.setItem(`tripData:${tripId}:${kind}`, JSON.stringify(value));
    }
    const trip = { ...state.trip, id: tripId };
    const trips = getTrips();
    const i = trips.findIndex((t) => getTripId(t) === tripId);
    if (i >= 0) trips[i] = trip;
    else trips.push(trip);
    writeTrips(trips);
  });
}

function removeLocalTrip(tripId) {
  withoutChangeEvents(() => {
    removeTripKeys(tripId);
    writeTrips(getTrips().filter((t) => getTripId(t) !== tripId));
  });
  dropShadow(tripId);
}

// Removes every trip and sync record from this browser (sign-out, or
// another account signing in). Doesn't touch the account.
export function clearLocalTrips() {
  withoutChangeEvents(() => {
    for (const t of getTrips()) removeTripKeys(getTripId(t));
    ["trips", "activeTripId", "currentTrip", "onboardingComplete"].forEach((k) => localStorage.removeItem(k));
    Object.keys(localStorage)
      .filter((k) => k.startsWith("sync:"))
      .forEach((k) => localStorage.removeItem(k));
  });
}

// Drops bookkeeping from earlier sync versions. Trips the first version
// marked as another account's are removed: they belong to whoever signed in
// before, and are in that account already.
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

// ── Talking to the account ───────────────────────────────────────────────

// Just enough to tell which trips changed: a full sync downloads the whole
// of a trip only when it's new here or changed since this browser last saw it.
const LIST_SELECT = "id, owner_id, legacy_id, updated_at, trip_members(user_id, role)";

// Your trips and the trips shared with you, tagged by annotate(). Both
// lists are asked for at once.
async function listTrips(supabase, userId, select = LIST_SELECT) {
  const [own, shared] = await Promise.all([
    supabase.from("trips").select(select).eq("owner_id", userId).order("created_at"),
    supabase.from("trip_members").select(`trip:trips(${select})`).eq("user_id", userId),
  ]);
  if (own.error) throw new Error(own.error.message);
  if (shared.error) throw new Error(shared.error.message);
  return [...(own.data ?? []), ...(shared.data ?? []).map((m) => m.trip)]
    .map((r) => annotate(r, userId))
    .filter(Boolean);
}

// Whole trips by account id: one request per 50 (keeps the address short).
async function fetchTrips(supabase, ids, userId) {
  const chunks = [];
  for (let i = 0; i < ids.length; i += 50) chunks.push(ids.slice(i, i + 50));
  const results = await Promise.all(chunks.map((c) => supabase.from("trips").select(TRIP_SELECT).in("id", c)));
  const failed = results.find((r) => r.error);
  if (failed) throw new Error(failed.error.message);
  return results.flatMap((r) => r.data ?? []).map((r) => annotate(r, userId)).filter(Boolean);
}

// Does this browser need the whole trip? Yes if it doesn't have it, or the
// account's copy (or your role on it) changed since it last synced.
function isStale(row, localIds) {
  if (!localIds.has(row._localId)) return true;
  const shadow = getShadow(row._localId);
  if (!shadow || !sameTime(shadow.updatedAt, row.updated_at)) return true;
  return (row._role ?? null) !== (shadow.trip?.sharedRole ?? null);
}

async function fetchTrip(supabase, id, userId) {
  const { data, error } = await supabase.from("trips").select(TRIP_SELECT).eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return annotate(data, userId);
}

// Deletes a trip from the account, or for a shared trip, leaves it.
async function deleteRemote(supabase, tripId, userId) {
  if (isSharedTripId(tripId)) {
    if (!userId) return { error: { message: "not signed in" } };
    return supabase.from("trip_members").delete().eq("trip_id", tripId.slice(SHARED.length)).eq("user_id", userId);
  }
  return supabase.from("trips").delete().eq("legacy_id", tripId);
}

// Tells the account about trips deleted here. Returns true when all are sent.
// Each is taken off the list by itself, re-reading it: more trips can be
// deleted while this waits for the network.
async function sendDeletions(supabase, userId) {
  let ok = true;
  for (const id of readSet(DELETED_KEY)) {
    const { error } = await deleteRemote(supabase, id, userId);
    if (error) {
      console.error("[sync] delete", id, error.message);
      ok = false;
      continue;
    }
    const left = readSet(DELETED_KEY);
    left.delete(id);
    writeSet(DELETED_KEY, left);
    dropShadow(id);
  }
  return ok;
}

// Sends one trip's changes. Returns true when the account has everything.
async function pushTrip(supabase, tripId, userId) {
  const local = localState(tripId);
  if (!local) return true;
  const shadow = getShadow(tripId);

  if (isSharedTripId(tripId)) {
    // Only editors send changes to a trip shared with them, and only once
    // it's been fetched (it can't be created from here).
    if (!shadow || roleOf(local.trip) !== "editor") return true;
  } else if (!shadow) {
    // New to the account (or first sign-in in this browser): save it whole.
    const { data: id, error } = await supabase.rpc("sync_trip", snapshotTrip(tripId));
    if (error) {
      console.error("[sync] create", tripId, error.message);
      return false;
    }
    const row = await fetchTrip(supabase, id, userId);
    if (row) setShadow(tripId, serverState(row));
    return true;
  }

  const changes = diffStates(shadow, local);
  if (!changes) return true;
  const { data, error } = await supabase.rpc("apply_trip_changes", { p_trip_id: shadow.id, ...changes });
  if (error) {
    console.error("[sync] save", tripId, error.message);
    if (error.code === "P0002") dropShadow(tripId); // gone from the account: recreate it
    return false;
  }
  const ids = { ...shadow.ids };
  for (const k of Object.keys(shadow.items ?? {})) if (!(k in local.items)) delete ids[k];
  for (const it of data?.items ?? []) ids[itemKey(it.day, it.client_key)] = it.id;
  setShadow(tripId, { ...local, id: shadow.id, updatedAt: data?.updated_at ?? shadow.updatedAt, ids });
  return true;
}

// Sends every change and deletion. Returns true when nothing is left.
async function pushAll(supabase, userId = localStorage.getItem(OWNER_KEY)) {
  let ok = await sendDeletions(supabase, userId);
  for (const t of getTrips()) {
    if (!(await pushTrip(supabase, getTripId(t), userId))) ok = false;
  }
  return ok;
}

// Merges the account's copy of a trip into this browser. Returns true if
// the local copy changed. `row` is a trips row, or for a trip that hasn't
// changed in the account, null: its last-synced copy stands in for it.
function reconcile(tripId, row) {
  const server = row ? serverState(row) : getShadow(tripId);
  if (!server) return false;
  const local = localState(tripId);
  if (!local) {
    writeLocal(tripId, server);
    setShadow(tripId, server);
    return true;
  }
  // No shadow (first sync of this trip in this browser): treat the account
  // as the base, so this browser's differences are kept and sent.
  const base = getShadow(tripId) ?? server;
  // Viewers and suggesters can't change a shared trip: the account's copy wins.
  const readOnly = isSharedTripId(tripId) && roleOf(server.trip) !== "editor";
  const merged = readOnly ? server : mergeStates(base, local, server);
  const changed = !same(merged, local);
  if (changed) writeLocal(tripId, merged);
  setShadow(tripId, server);
  return changed;
}

// Saves one trip right away (e.g. before sharing it) and returns its id in
// the account. Throws if it can't be saved.
export async function pushTripNow(supabase, tripId) {
  const userId = localStorage.getItem(OWNER_KEY);
  if (!(await pushTrip(supabase, tripId, userId))) {
    // Possibly removed from the account in the meantime: one retry creates it.
    if (!(await pushTrip(supabase, tripId, userId))) throw new Error("Couldn't save the trip to your account");
  }
  const shadow = getShadow(tripId);
  if (!shadow?.id) throw new Error("Couldn't save the trip to your account");
  return shadow.id;
}

// ── The running sync ─────────────────────────────────────────────────────

// Starts syncing for whoever is signed in with `supabase` (a browser
// client), and follows sign-in / sign-out. Returns a stop function.
//   onSynced({ changed, added, initial }) runs after changes come in.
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
  let channel = null;
  const remoteTimers = new Map();

  const status = (state, extra = {}) => onStatus?.({ state, ...extra });
  const queue = (fn) =>
    (running = running.then(fn).catch((err) => {
      console.error("[sync]", err);
      status("error", { error: err?.message ?? "Couldn't sync" });
    }));

  const announce = (changed, added, initial) => {
    if (changed) {
      window.dispatchEvent?.(new Event(TRIP_DATA_EVENT));
      window.dispatchEvent?.(new CustomEvent(SYNCED_EVENT, { detail: { initial } }));
    }
    onSynced?.({ changed, added, initial });
    status("synced", { changed, added });
  };

  // Changes are recorded whether or not anyone is signed in, so edits made
  // while a session lapsed still reach the account later.
  const unsubscribe = onStorageChange((tripId, { deleted }) => {
    if (!localStorage.getItem(OWNER_KEY) && !userId) return; // signed-out browser
    if (deleted) {
      // Queued even without a shadow: it may be in the account from before
      // this browser last synced. Deleting a trip that isn't there is harmless.
      const gone = readSet(DELETED_KEY);
      gone.add(tripId);
      writeSet(DELETED_KEY, gone);
      dropShadow(tripId);
    }
    if (userId) schedulePush();
  });

  function schedulePush() {
    clearTimeout(timer);
    timer = setTimeout(
      () =>
        queue(async () => {
          status("syncing");
          const ok = await pushAll(supabase, userId);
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
      if (owner && owner !== userId) clearLocalTrips(); // another account's trips

      // Deletions first, so a deleted trip doesn't come back.
      await sendDeletions(supabase, userId);

      const rows = await listTrips(supabase, userId);
      const localIds = new Set(getTrips().map(getTripId));
      const full = new Map(
        (await fetchTrips(supabase, rows.filter((r) => isStale(r, localIds)).map((r) => r.id), userId)).map((r) => [r._localId, r]),
      );
      // Unchanged trips stay out of byId's full rows: nothing to merge.
      const byId = new Map(rows.map((r) => [r._localId, full.get(r._localId) ?? null]));
      let changed = false;
      let added = 0;
      // Not sent yet, or deleted while the trips above were downloading.
      const deleted = readSet(DELETED_KEY);

      for (const t of getTrips()) {
        const id = getTripId(t);
        if (byId.has(id)) {
          changed = reconcile(id, byId.get(id)) || changed;
        } else if (getShadow(id) || isSharedTripId(id)) {
          removeLocalTrip(id); // deleted on another device, or no longer shared with you
          changed = true;
        }
        // else: new here, created by pushAll below
      }
      for (const [id, row] of byId) {
        if (!row || deleted.has(id) || getTrips().some((t) => getTripId(t) === id)) continue;
        reconcile(id, row); // only in the account: bring it here
        changed = true;
        added++;
      }

      await pushAll(supabase, userId);
      localStorage.setItem(OWNER_KEY, userId);
      lastPull = Date.now();
      const initial = !initialDone;
      initialDone = true;
      announce(changed, added, initial);
      subscribe(rows.filter((r) => r._role).map((r) => r.id));
    });
  }

  // Live updates: Supabase Realtime tells us when one of our trips changes,
  // when a trip shared with us changes, and when we join or leave one.
  // Rebuilt when the set of shared trips changes.
  let liveKey = null;
  function subscribe(sharedIds = []) {
    if (!userId || typeof supabase.channel !== "function") return;
    const key = `${userId}:${[...sharedIds].sort().join(",")}`;
    if (channel && key === liveKey) return;
    unsubscribeLive();
    liveKey = key;
    let ch = newChannel(supabase, `trips:${userId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "trips", filter: `owner_id=eq.${userId}` },
        onRemote,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "trip_members", filter: `user_id=eq.${userId}` },
        onMembership,
      );
    // Realtime filters take up to 100 ids; beyond that, focus and the
    // membership channel still bring changes in.
    const ids = sharedIds.slice(0, 100);
    if (ids.length) {
      ch = ch.on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "trips", filter: `id=in.(${ids.join(",")})` },
        onRemote,
      );
    }
    channel = ch.subscribe();
  }

  function unsubscribeLive() {
    if (channel) supabase.removeChannel?.(channel);
    channel = null;
    liveKey = null;
  }

  // Joined a trip, left one, or the owner changed our role: resync.
  let membershipTimer = null;
  function onMembership() {
    clearTimeout(membershipTimer);
    membershipTimer = setTimeout(fullSync, REMOTE_DELAY_MS);
  }

  function onRemote(payload) {
    if (payload.eventType === "DELETE") {
      const gone = payload.old?.id;
      const local = getTrips().find((t) => getShadow(getTripId(t))?.id === gone);
      if (!local) return;
      queue(async () => {
        removeLocalTrip(getTripId(local));
        announce(true, 0, false);
      });
      return;
    }
    const row = payload.new;
    if (!row?.id) return;
    const tripId = row.owner_id && row.owner_id !== userId ? SHARED + row.id : (row.legacy_id ?? row.id);
    // Our own save coming back: nothing new.
    if (sameTime(getShadow(tripId)?.updatedAt, row.updated_at)) return;
    clearTimeout(remoteTimers.get(row.id));
    remoteTimers.set(
      row.id,
      setTimeout(
        () =>
          queue(async () => {
            const full = await fetchTrip(supabase, row.id, userId);
            if (!full) return;
            const isNew = !getTrips().some((t) => getTripId(t) === tripId);
            if (isNew && readSet(DELETED_KEY).has(tripId)) return;
            const changed = reconcile(tripId, full);
            await pushTrip(supabase, tripId, userId); // send anything only this browser had
            announce(changed, isNew ? 1 : 0, false);
          }),
        REMOTE_DELAY_MS,
      ),
    );
  }

  function onFocus() {
    if (document.visibilityState === "visible" && userId && Date.now() - lastPull > PULL_ON_FOCUS_AFTER_MS) {
      fullSync();
    }
  }

  const { data: authSub } = supabase.auth.onAuthStateChange((event, session) => {
    const next = session?.user?.id ?? null;
    if (next === userId) return;
    unsubscribeLive();
    userId = next;
    initialDone = false;
    // Supabase advises not awaiting other calls inside this callback.
    if (userId) setTimeout(fullSync, 0);
  });
  const onOnline = () => userId && fullSync();
  const onSyncNow = () => userId && fullSync();
  document.addEventListener("visibilitychange", onFocus);
  window.addEventListener?.("online", onOnline);
  window.addEventListener?.(SYNC_NOW_EVENT, onSyncNow);

  return () => {
    clearTimeout(timer);
    clearTimeout(membershipTimer);
    remoteTimers.forEach(clearTimeout);
    unsubscribe();
    unsubscribeLive();
    authSub?.subscription?.unsubscribe();
    document.removeEventListener("visibilitychange", onFocus);
    window.removeEventListener?.("online", onOnline);
    window.removeEventListener?.(SYNC_NOW_EVENT, onSyncNow);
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
    saved = await pushAll(supabase, localStorage.getItem(OWNER_KEY));
  } catch (err) {
    console.error("[sync] final push", err);
  }
  if (!saved && !force) return { ok: false, unsaved: true };
  await supabase.auth.signOut();
  clearLocalTrips();
  return { ok: true };
}

// ── Lookups for sharing (lib/tripSharing.js) ─────────────────────────────

// The account id of a trip in this browser (after it has synced), or null.
export function accountTripId(tripId) {
  const trip = getTrips().find((t) => getTripId(t) === tripId);
  if (trip?.accountId) return trip.accountId;
  return getShadow(tripId)?.id ?? null;
}

// This browser's id for an account trip, once it has synced here, or null.
export function localTripIdFor(accountId) {
  for (const t of getTrips()) {
    const id = getTripId(t);
    if (t.accountId === accountId || getShadow(id)?.id === accountId) return id;
  }
  return null;
}

// The account id of the stop at `index` in a day's list (as pages show it),
// or null if it hasn't synced yet. Suggestions about a stop need this.
export function accountStopId(tripId, dateKey, index) {
  const list = readJSON(`dayActivities:${tripId}:${dateKey}`, []);
  if (!Array.isArray(list) || !list[index]) return null;
  const seen = new Map();
  let key = null;
  list.forEach((a, i) => {
    if (!a || typeof a !== "object") return;
    const base = text(String(a.id ?? a.name ?? "stop"), 300);
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    if (i === index) key = itemKey(dateKey, `${base}#${n}`);
  });
  return (key && getShadow(tripId)?.ids?.[key]) ?? null;
}

// Keeps the signed-in person's trips in their account (Supabase), so they
// open on any device. This browser stays the working copy: pages read and
// write localStorage as before, and this file copies changes up and pulls
// down trips edited elsewhere.
//
// What's synced: the trip, its trip style, each day's starting point and
// start time, and every stop in each day's plan. Checklist, budget,
// travelers, ratings and notes stay in this browser for now.
//
// Bookkeeping on each local trip:
//   cloudId        the trip's id in the account
//   cloudOwner     the account it belongs to (another person signing in on
//                  this browser doesn't get your trips)
//   cloudSyncedAt  the account copy's updated_at at the last sync

import {
  getTrips,
  addTripRaw,
  setTripCloudInfo,
  getChangedTripIds,
  clearTripChanged,
  getDeletedCloudIds,
  clearDeletedCloudId,
  getDayActivities,
  saveDayActivities,
  getTripActivityProfile,
  saveTripActivityProfile,
  getDayStart,
  saveDayStart,
  getDayMeta,
  saveDayMeta,
  withoutChangeTracking,
} from "@/lib/storage";
import { dayKey, getDaysArray } from "@/lib/utils";

const TIME_BLOCKS = ["Morning", "Afternoon", "Evening"];
const isoDay = (d) => dayKey(new Date(d));

// ── Shapes: local objects ↔ database rows ────────────────────────────────

export function tripToRow(trip, profile) {
  return {
    legacy_id: trip.id,
    destination: trip.destination,
    place_id: trip.placeId ?? null,
    start_date: isoDay(trip.startDate),
    end_date: isoDay(trip.endDate),
    activity_profile: profile ?? null,
    visibility: ["private", "followers", "public"].includes(trip.visibility) ? trip.visibility : "private",
  };
}

// Local trip fields from a database row. Dates are saved at noon, like the
// date picker does, so they don't slip a day in other time zones.
export function rowToTrip(row) {
  const noon = (d) => new Date(`${d}T12:00:00`).toISOString();
  return {
    id: row.legacy_id || `cloud_${row.id}`,
    destination: row.destination,
    placeId: row.place_id ?? undefined,
    startDate: noon(row.start_date),
    endDate: noon(row.end_date),
    visibility: row.visibility ?? "private",
  };
}

export function stopToRow(stop, tripId, day, position) {
  const loc = stop.location;
  return {
    trip_id: tripId,
    day,
    position,
    place_id: stop.id ? String(stop.id).slice(0, 300) : null,
    name: String(stop.name || "Untitled stop").slice(0, 200),
    category: stop.category ? String(stop.category).slice(0, 40) : null,
    interest: stop.interest ? String(stop.interest).slice(0, 40) : null,
    time_block: TIME_BLOCKS.includes(stop.timeBlock) ? stop.timeBlock : null,
    fixed_time: Number.isFinite(stop.fixedTime) ? stop.fixedTime : null,
    lat: Number.isFinite(loc?.lat) ? loc.lat : null,
    lng: Number.isFinite(loc?.lng) ? loc.lng : null,
    place: stop,
  };
}

export function rowToStop(row) {
  return {
    ...(row.place ?? {}),
    id: row.place?.id ?? row.place_id ?? row.id,
    name: row.name,
    category: row.category ?? row.place?.category,
    timeBlock: row.time_block ?? row.place?.timeBlock ?? "Morning",
    ...(row.fixed_time != null ? { fixedTime: row.fixed_time } : {}),
    ...(row.lat != null && row.lng != null ? { location: { lat: row.lat, lng: row.lng } } : {}),
  };
}

// ── Push: this browser → account ─────────────────────────────────────────

export async function pushTrip(supabase, userId, trip) {
  const { data: saved, error } = await supabase
    .from("trips")
    .upsert({ ...tripToRow(trip, getTripActivityProfile(trip)), owner_id: userId }, { onConflict: "owner_id,legacy_id" })
    .select("id, updated_at")
    .single();
  if (error) throw error;

  const days = getDaysArray(trip.startDate, trip.endDate).map((d) => dayKey(d.date));
  const dayRows = days
    .map((day) => {
      const start = getDayStart(trip, day);
      const meta = getDayMeta(trip, day);
      if (!start && meta?.startTime == null) return null;
      return { trip_id: saved.id, day, start_place: start ?? null, start_time: meta?.startTime ?? null };
    })
    .filter(Boolean);
  const items = days.flatMap((day) => getDayActivities(trip, day).map((stop, i) => stopToRow(stop, saved.id, day, i)));

  // Replace the plan: simplest way to keep order, moves and removals right.
  const delDays = await supabase.from("trip_days").delete().eq("trip_id", saved.id);
  if (delDays.error) throw delDays.error;
  if (dayRows.length) {
    const r = await supabase.from("trip_days").insert(dayRows);
    if (r.error) throw r.error;
  }
  const delItems = await supabase.from("trip_items").delete().eq("trip_id", saved.id);
  if (delItems.error) throw delItems.error;
  if (items.length) {
    const r = await supabase.from("trip_items").insert(items);
    if (r.error) throw r.error;
  }

  setTripCloudInfo(trip.id, { cloudId: saved.id, cloudOwner: userId, cloudSyncedAt: saved.updated_at });
  return saved.id;
}

// ── Pull: account → this browser ─────────────────────────────────────────

async function writeLocalPlan(supabase, localTrip, cloudRow) {
  const [{ data: days, error: e1 }, { data: items, error: e2 }] = await Promise.all([
    supabase.from("trip_days").select("*").eq("trip_id", cloudRow.id),
    supabase.from("trip_items").select("*").eq("trip_id", cloudRow.id).order("day").order("position"),
  ]);
  if (e1) throw e1;
  if (e2) throw e2;

  withoutChangeTracking(() => {
    const byDay = {};
    for (const row of items ?? []) (byDay[row.day] ??= []).push(rowToStop(row));
    for (const d of getDaysArray(localTrip.startDate, localTrip.endDate)) {
      const key = dayKey(d.date);
      saveDayActivities(localTrip, key, byDay[key] ?? []);
      const day = days?.find((x) => x.day === key);
      saveDayStart(localTrip, key, day?.start_place ?? null);
      saveDayMeta(localTrip, key, day?.start_time != null ? { ...getDayMeta(localTrip, key), startTime: day.start_time } : getDayMeta(localTrip, key));
    }
    if (cloudRow.activity_profile) saveTripActivityProfile(localTrip, cloudRow.activity_profile);
  });
}

// Adds trips that exist only in the account, and refreshes ones changed on
// another device (unless they also have unsynced changes here: then this
// browser's copy wins and is pushed next).
export async function pullTrips(supabase, userId) {
  const { data: rows, error } = await supabase
    .from("trips")
    .select("id, legacy_id, destination, place_id, start_date, end_date, activity_profile, visibility, updated_at")
    .eq("owner_id", userId);
  if (error) throw error;

  const changed = new Set(getChangedTripIds());
  const deleted = new Set(getDeletedCloudIds());
  let added = 0;
  let refreshed = 0;

  for (const row of rows ?? []) {
    if (deleted.has(row.id)) continue;
    const local = getTrips().find((t) => t.cloudId === row.id || (t.id === row.legacy_id && (!t.cloudOwner || t.cloudOwner === userId)));
    if (!local) {
      const trip = withoutChangeTracking(() => addTripRaw({ ...rowToTrip(row), cloudId: row.id, cloudOwner: userId, cloudSyncedAt: row.updated_at }));
      await writeLocalPlan(supabase, trip, row);
      added++;
    } else if (!changed.has(local.id) && (!local.cloudSyncedAt || row.updated_at > local.cloudSyncedAt)) {
      const fields = rowToTrip(row);
      setTripCloudInfo(local.id, {
        destination: fields.destination,
        placeId: fields.placeId,
        startDate: fields.startDate,
        endDate: fields.endDate,
        visibility: fields.visibility,
        cloudId: row.id,
        cloudOwner: userId,
        cloudSyncedAt: row.updated_at,
      });
      await writeLocalPlan(supabase, { ...local, ...fields }, row);
      refreshed++;
    }
  }
  return { added, refreshed };
}

// ── One full sync ────────────────────────────────────────────────────────
// Deletes, then pulls, then pushes trips changed here (and trips never
// uploaded, the first time someone signs in on this browser).

export async function syncNow(supabase, userId) {
  for (const cloudId of getDeletedCloudIds()) {
    const { error } = await supabase.from("trips").delete().eq("id", cloudId);
    if (!error) clearDeletedCloudId(cloudId);
  }

  const pulled = await pullTrips(supabase, userId);

  const changed = new Set(getChangedTripIds());
  const toPush = getTrips().filter(
    (t) => (!t.cloudOwner || t.cloudOwner === userId) && (changed.has(t.id) || !t.cloudId),
  );
  let pushed = 0;
  for (const trip of toPush) {
    await pushTrip(supabase, userId, trip);
    clearTripChanged(trip.id);
    pushed++;
  }
  return { ...pulled, pushed };
}

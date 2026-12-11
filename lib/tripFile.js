// A trip as one file (the "trip file" on Import and export): the trip itself
// plus everything saved for it, so it can be backed up or opened elsewhere.

import { addTrip, saveDayActivities, saveDayStart, saveDayMeta, saveTripActivityProfile, saveTripData } from "@/lib/storage";

// Saved keys that belong to a trip: "<kind>:<tripId>" or "<kind>:<tripId>:…".
// Older trip ids can contain colons, so match the whole id, not a split part.
export function tripKeys(trip) {
  const tag = `:${trip.id}`;
  return Object.keys(localStorage).filter(
    (k) => k.slice(k.indexOf(":")) === tag || k.slice(k.indexOf(":")).startsWith(`${tag}:`),
  );
}

export function buildTripFile(trip) {
  const data = {};
  for (const k of tripKeys(trip)) {
    try {
      data[k.replace(`:${trip.id}`, "")] = JSON.parse(localStorage.getItem(k));
    } catch {
      // skip anything that isn't JSON
    }
  }
  return { exploretime: 1, trip, data };
}

// Adds the trip in a trip file as a new trip, with its saved data. Returns
// the new trip, or throws when the file isn't a trip file.
export function importTripFile(json) {
  if (json?.exploretime !== 1 || !json.trip?.destination || !json.trip?.startDate || !json.trip?.endDate) {
    throw new Error("Not an ExploreTime trip file");
  }
  const { id: _old, ...fields } = json.trip;
  const added = addTrip(fields);
  // Through the storage functions, so the trip syncs to the account too.
  for (const [k, v] of Object.entries(json.data ?? {})) {
    const kind = k.split(":")[0];
    const rest = k.slice(kind.length + 1);
    if (kind === "dayActivities" && rest && Array.isArray(v)) saveDayActivities(added, rest, v);
    else if (kind === "dayStart" && rest) saveDayStart(added, rest, v);
    else if (kind === "dayMeta" && rest && v && typeof v === "object") saveDayMeta(added, rest, v);
    else if (kind === "tripActivityProfile" && !rest) saveTripActivityProfile(added, v);
    else if (kind === "tripData" && rest) saveTripData(added, rest, v);
  }
  return added;
}

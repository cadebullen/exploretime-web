// Multi-city trips. The trip's destination is its main city; other cities
// cover a range of days, saved as trip data "cities":
//   [{ id, name, placeId, from, to }]   (from / to are day numbers, 1-based)
// Every day not covered by another city is in the main city.
import { getTripData, saveTripData } from "@/lib/storage";

export function getCities(trip) {
  const list = getTripData(trip, "cities", []);
  return Array.isArray(list) ? list.filter((c) => c && c.name && Number.isInteger(c.from) && Number.isInteger(c.to)) : [];
}

export function saveCities(trip, list) {
  saveTripData(trip, "cities", [...list].sort((a, b) => a.from - b.from));
}

const main = (trip) => ({ id: "main", name: trip.destination, placeId: trip.placeId ?? null, main: true });

// The city for day n: { name, placeId, main? }.
export function cityForDay(trip, n) {
  return getCities(trip).find((c) => n >= c.from && n <= c.to) ?? main(trip);
}

// The trip as a sequence of stays: [{ id, name, placeId, from, to, main? }],
// joining runs of days in the same city.
export function legs(trip, dayCount) {
  const out = [];
  for (let n = 1; n <= dayCount; n++) {
    const c = cityForDay(trip, n);
    const last = out[out.length - 1];
    if (last && last.id === c.id) last.to = n;
    else out.push({ ...c, from: n, to: n });
  }
  return out;
}

// An error message if a new city's days clash with another added city.
export function clash(trip, from, to, ignoreId = null) {
  if (!(from >= 1 && to >= from)) return "Pick a first and last day.";
  const other = getCities(trip).find((c) => c.id !== ignoreId && from <= c.to && to >= c.from);
  return other ? `Those days overlap ${other.name.split(",")[0]} (Day ${other.from} to ${other.to}).` : null;
}

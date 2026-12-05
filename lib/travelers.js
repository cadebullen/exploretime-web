// Who's going on a trip, saved per trip. Accounts aren't built yet, so
// people are just names; "invited" people haven't been sent anything.
import { getTripData, saveTripData } from "@/lib/storage";

const YOU = { id: "you", name: "You", role: "Organizer", status: "going", can: "edit" };

export function getTravelers(trip) {
  const list = getTripData(trip, "travelers", null);
  return Array.isArray(list) && list.length ? list : [YOU];
}

export function saveTravelers(trip, list) {
  saveTripData(trip, "travelers", list);
}

export function initials(name) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("");
}

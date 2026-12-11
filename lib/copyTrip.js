// Copies someone's shared trip into your own trips, starting on the date
// you pick. Day 1 of theirs becomes your Day 1, and so on.
import { addTrip, saveDayActivities, saveDayStart, saveTripActivityProfile } from "@/lib/storage";
import { dayKey } from "@/lib/utils";
import { rowToStop } from "@/lib/cloudSync";

const addDays = (date, n) => {
  const d = new Date(date);
  d.setDate(d.getDate() + n);
  return d;
};

export function copySharedTrip({ trip, items, days }, startDate) {
  const start = new Date(`${startDate}T12:00:00`);
  const theirStart = new Date(`${trip.start_date}T12:00:00`);
  const length = Math.round((new Date(`${trip.end_date}T12:00:00`) - theirStart) / 86400000);
  const copy = addTrip({
    destination: trip.destination,
    placeId: trip.place_id ?? undefined,
    startDate: start.toISOString(),
    endDate: addDays(start, length).toISOString(),
    copiedFrom: trip.id,
  });
  const offset = (day) => Math.round((new Date(`${day}T12:00:00`) - theirStart) / 86400000);
  const byDay = {};
  for (const row of items) (byDay[offset(row.day)] ??= []).push(rowToStop(row));
  for (const [i, stops] of Object.entries(byDay)) {
    // Copy what to see, not their bookings or notes.
    const clean = stops.map(({ booked, bookedVia, note, ...s }) => s);
    saveDayActivities(copy, dayKey(addDays(start, Number(i))), clean);
  }
  for (const d of days) {
    if (d.start_place) saveDayStart(copy, dayKey(addDays(start, offset(d.day))), d.start_place);
  }
  if (trip.activity_profile) saveTripActivityProfile(copy, trip.activity_profile);
  return copy;
}

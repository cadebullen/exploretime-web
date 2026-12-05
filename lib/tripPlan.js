// Read-only views of a whole trip's plan, for the trip section pages
// (today, checklist, budget, rate, search, export).

import { getDayActivities, getDayMeta } from "@/lib/storage";
import { dayKey, getDaysArray } from "@/lib/utils";
import { orderPlan } from "@/lib/planOrder";
import { buildTimeline } from "@/lib/timeline";

// [{ n, date, key, label, stops: [...ordered places], times }] for every day.
// Times leave out travel between stops, so they're a rough guide.
export function tripDays(trip) {
  return getDaysArray(trip.startDate, trip.endDate).map((d, i) => {
    const key = dayKey(d.date);
    const stops = orderPlan(getDayActivities(trip, key));
    const start = getDayMeta(trip, key)?.startTime ?? 9 * 60;
    return {
      n: i + 1,
      date: d.date,
      key,
      label: `Day ${i + 1}`,
      stops,
      times: buildTimeline(stops, () => 0, start),
    };
  });
}

export function allStops(trip) {
  return tripDays(trip).flatMap((d) => d.stops.map((stop) => ({ day: d, stop })));
}

export function shortDate(date) {
  return date.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

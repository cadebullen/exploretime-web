"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { findTripBySlug, setActiveTrip } from "@/lib/storage";
import { getDaysArray } from "@/lib/utils";
import { SYNCED_EVENT } from "@/lib/sync";

// Loads the trip named in the address (/trips/<slug>/...), and again after a
// sync brings changes. Sends the visitor home when there's no such trip.
// Returns null until it's loaded.
export function useTripPage() {
  const params = useParams();
  const router = useRouter();
  const [state, setState] = useState(null);

  useEffect(() => {
    const load = () => {
      const trip = findTripBySlug(params.trip);
      if (!trip) {
        router.replace("/trips");
        return;
      }
      setActiveTrip(trip.id);
      setState({ trip, days: getDaysArray(trip.startDate, trip.endDate) });
    };
    load();
    // A sync that brought changes from another device: hand the page a fresh
    // trip object, so effects that read storage for it run again.
    window.addEventListener(SYNCED_EVENT, load);
    return () => window.removeEventListener(SYNCED_EVENT, load);
  }, [params.trip, router]);

  return state;
}

const NUMBERS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty"];

export function countWord(n) {
  return NUMBERS[n] ?? String(n);
}

// "December 9 to 19, 2026"
export function tripDateRange(days) {
  if (!days?.length) return "";
  const first = days[0].date;
  const last = days[days.length - 1].date;
  if (first.getMonth() === last.getMonth() && first.getFullYear() === last.getFullYear()) {
    return `${first.toLocaleDateString("en-US", { month: "long" })} ${first.getDate()} to ${last.getDate()}, ${last.getFullYear()}`;
  }
  return `${first.toLocaleDateString("en-US", { month: "long", day: "numeric" })} to ${last.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}`;
}

// Whole days from today until the trip starts (negative once it has started).
export function daysUntil(trip) {
  const start = new Date(trip.startDate);
  start.setHours(0, 0, 0, 0);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((start - today) / 86400000);
}

// "About 3 months to go", "Starts tomorrow", "Day 2 of 5", "Back from it"
export function tripTiming(trip, days) {
  const until = daysUntil(trip);
  if (until > 60) return `About ${Math.round(until / 30)} months to go`;
  if (until > 13) return `About ${Math.round(until / 7)} weeks to go`;
  if (until > 1) return `${until} days to go`;
  if (until === 1) return "Starts tomorrow";
  const n = -until + 1;
  if (n <= days.length) return `Day ${n} of ${days.length}`;
  return "This trip is over";
}

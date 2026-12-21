"use client";

import { useEffect, useState } from "react";

// Notification and privacy preferences kept in this browser (Settings).

export const NOTIFY = [
  ["tripSoon", "Trips coming up", "A reminder in the month before each trip."],
  ["toBook", "Places to book", "Stops on your plan that take reservations and aren't booked yet."],
  ["rateTrip", "Rating a trip", "After a trip ends, a nudge to rate it."],
  ["follow", "New followers", null],
  ["like", "Likes on your posts", null],
  ["comment", "Comments on your posts", null],
];
const NOTIFY_KEY = "notificationPrefs";
const VIS_KEY = "defaultVisibility";

function read(key, fallback) {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? "null");
    return v ?? fallback;
  } catch {
    return fallback;
  }
}

// { tripSoon: true, … }; anything not saved is on.
export function getNotifyPrefs() {
  const saved = read(NOTIFY_KEY, {});
  return Object.fromEntries(NOTIFY.map(([k]) => [k, saved[k] !== false]));
}

export function saveNotifyPrefs(prefs) {
  localStorage.setItem(NOTIFY_KEY, JSON.stringify(prefs));
}

// "private" (default), "followers" or "public": what a new trip starts as.
export function getDefaultVisibility() {
  const v = read(VIS_KEY, "private");
  return ["private", "followers", "public"].includes(v) ? v : "private";
}

export function saveDefaultVisibility(v) {
  localStorage.setItem(VIS_KEY, JSON.stringify(v));
}

export function useNotifyPrefs() {
  const [prefs, setPrefs] = useState(() => Object.fromEntries(NOTIFY.map(([k]) => [k, true])));
  useEffect(() => setPrefs(getNotifyPrefs()), []);
  return [
    prefs,
    (next) => {
      setPrefs(next);
      saveNotifyPrefs(next);
    },
  ];
}

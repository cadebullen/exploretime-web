"use client";

import { useEffect, useState } from "react";
import { getSettings, saveSettings } from "@/lib/notifications";
import { loadSupabase } from "@/components/AuthProvider";

// What the Notifications page shows, and what new trips start as. Signed in
// these follow the account (user_settings: prefs.page, default_visibility);
// signed out they stay in this browser.

export const NOTIFY = [
  ["tripSoon", "Trips coming up", "A reminder in the month before each trip."],
  ["toBook", "Places to book", "Stops on your plan that take reservations and aren't booked yet."],
  ["rateTrip", "Rating a trip", "After a trip ends, a nudge to rate it."],
  ["suggestion", "Suggestions on your trips", null],
  ["suggestion_decided", "Answers to your suggestions", null],
  ["member_joined", "People joining your trips", null],
  ["comment", "Comments on your posts", null],
  ["follow", "New followers", null],
  ["like", "Likes on your posts", null],
];
const NOTIFY_KEY = "notificationPrefs";
const VIS_KEY = "defaultVisibility";
const VISIBILITIES = ["private", "followers", "public"];

function read(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") ?? fallback;
  } catch {
    return fallback;
  }
}

const fill = (saved = {}) => Object.fromEntries(NOTIFY.map(([k]) => [k, saved?.[k] !== false]));

// This browser's copy: { page: {kind: bool}, defaultVisibility }.
export function localPrefs() {
  const vis = read(VIS_KEY, "private");
  return { page: fill(read(NOTIFY_KEY, {})), defaultVisibility: VISIBILITIES.includes(vis) ? vis : "private" };
}

function keepLocal({ page, defaultVisibility }) {
  try {
    if (page) localStorage.setItem(NOTIFY_KEY, JSON.stringify(page));
    if (defaultVisibility) localStorage.setItem(VIS_KEY, JSON.stringify(defaultVisibility));
  } catch {}
}

// { page, defaultVisibility, email? }; email only when signed in.
export async function loadPrefs(supabase, user) {
  if (!supabase || !user) return localPrefs();
  try {
    const s = await getSettings(supabase);
    const prefs = { page: fill(s.prefs?.page), defaultVisibility: s.defaultVisibility, email: s.email };
    keepLocal(prefs); // so the next page load starts right
    return prefs;
  } catch {
    return localPrefs();
  }
}

// Pass what changed: { page?, defaultVisibility?, email? }.
export async function savePrefs(supabase, user, change) {
  keepLocal(change);
  if (!user) return;
  // Signed in but the account library is still loading: wait for it.
  const sb = supabase ?? (await loadSupabase());
  if (!sb) return;
  await saveSettings(sb, user.id, {
    ...(change.page ? { prefs: { page: change.page } } : {}),
    ...(change.defaultVisibility ? { defaultVisibility: change.defaultVisibility } : {}),
    ...(change.email ? { email: change.email } : {}),
  });
}

// What a new trip starts as (the last known value; see loadPrefs).
export function getDefaultVisibility() {
  return localPrefs().defaultVisibility;
}

// [prefs | null while loading, setPrefs(change)]
export function usePrefs(supabase, user) {
  const [prefs, setPrefs] = useState(null);
  useEffect(() => {
    let alive = true;
    loadPrefs(supabase, user).then((p) => alive && setPrefs(p));
    return () => {
      alive = false;
    };
  }, [supabase, user]);
  const change = (c) => {
    setPrefs((p) => ({ ...p, ...c, ...(c.email ? { email: { ...p?.email, ...c.email } } : {}) }));
    return savePrefs(supabase, user, c);
  };
  return [prefs, change];
}

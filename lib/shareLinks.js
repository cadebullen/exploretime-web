"use client";

// View-only links to a trip's day-by-day plan: anyone with the link can see
// the destination, dates, starting points and stops, without signing in and
// even when the trip is private. Never the budget, checklist or other trip
// data; booking details and notes on stops are left out. The owner can turn
// a link off at any time.
//
//   const { url } = await shareTripLink(supabase, trip.id, { signedIn }); // anyone
//   const plan = await tripByShareLink(supabase, token);                 // anyone
//
// Signed in, the link always shows the trip as it is now. Signed out, the
// trip only exists in this browser, so sharing uploads a read-only copy of
// the plan (a "guest" link): it shows the plan as it was when shared, and
// sharing again refreshes it. This browser keeps the key that refreshes or
// turns it off; guest links expire 90 days after the last refresh. When the
// person signs in, their guest links become live links with the same
// address (claimGuestShares, run by CloudSync after each sync).
//
// Pages: the link points at /t/<token>, which reads the plan with
// tripByShareLink() (works signed out, for both kinds).

import { pushTripNow, snapshotTrip, accountTripId } from "@/lib/sync";

const GUEST_PREFIX = "guestShare:"; // + local trip id → { token, manageKey, expiresAt, sharedAt }

const TOKEN = /^[0-9a-f]{32}$/;

export function shareLinkUrl(token, origin = (typeof window !== "undefined" && window.location?.origin) || "") {
  return `${origin}/t/${token}`;
}

// Saves the trip to the account (so the link shows the latest plan) and
// returns a new link: { token, url, tripId (in the account) }.
export async function createShareLink(supabase, localTripId) {
  const tripId = await pushTripNow(supabase, localTripId);
  const { data, error } = await supabase
    .from("trip_share_links")
    .insert({ trip_id: tripId })
    .select("token")
    .single();
  if (error) throw error;
  return { token: data.token, url: shareLinkUrl(data.token), tripId };
}

// The trip's links that still work, newest first: [{ token, url, created_at }].
// tripId is the account id (from createShareLink or pushTripNow).
export async function listShareLinks(supabase, tripId) {
  const { data, error } = await supabase
    .from("trip_share_links")
    .select("token, created_at")
    .eq("trip_id", tripId)
    .is("revoked_at", null)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((l) => ({ ...l, url: shareLinkUrl(l.token) }));
}

// Turns a link off. Anyone who opens it afterwards gets "not found".
export async function revokeShareLink(supabase, token) {
  const { error } = await supabase
    .from("trip_share_links")
    .update({ revoked_at: new Date().toISOString() })
    .eq("token", token);
  if (error) throw error;
}

// ── One call for everyone ────────────────────────────────────────────────

// Signed in: a live link (createShareLink). Signed out: a guest link (a
// read-only copy), or a refresh of this trip's existing one.
// → { token, url, guest: boolean, expiresAt? }
export async function shareTripLink(supabase, localTripId, { signedIn = false } = {}) {
  if (signedIn && supabase) {
    const link = await createShareLink(supabase, localTripId);
    return { token: link.token, url: link.url, guest: false };
  }
  return shareAsGuest(localTripId);
}

// ── Guest links (signed out) ─────────────────────────────────────────────

function readGuest(localTripId) {
  try {
    return JSON.parse(localStorage.getItem(GUEST_PREFIX + localTripId) ?? "null");
  } catch {
    return null;
  }
}

// This trip's guest link in this browser, or null:
// { token, url, expiresAt, sharedAt }.
export function getGuestShare(localTripId) {
  const g = readGuest(localTripId);
  if (!g?.token || Date.parse(g.expiresAt) <= Date.now()) return null;
  return { token: g.token, url: shareLinkUrl(g.token), expiresAt: g.expiresAt, sharedAt: g.sharedAt };
}

// The plan fields of a trip in this browser, in the shape the server keeps.
export function guestPlan(localTripId) {
  const snap = snapshotTrip(localTripId);
  if (!snap) throw new Error("This trip needs dates before it can be shared");
  const t = snap.p_trip;
  return {
    trip: {
      title: t.client?.title ?? null,
      destination: t.destination,
      place_id: t.place_id,
      start_date: t.start_date,
      end_date: t.end_date,
      activity_profile: t.activity_profile,
    },
    days: snap.p_days.map(({ day, start_time }) => ({ day, start_time })),
    items: snap.p_items.map(({ day, position, place_id, name, category, time_block, fixed_time, lat, lng, place }) => ({
      day, position, place_id, name, category, time_block, fixed_time, lat, lng, place,
    })),
  };
}

async function readError(res) {
  try {
    return (await res.json()).error ?? `HTTP ${res.status}`;
  } catch {
    return `HTTP ${res.status}`;
  }
}

// Creates this trip's guest link, or refreshes it with the latest plan.
// → { token, url, guest: true, expiresAt }
export async function shareAsGuest(localTripId) {
  const plan = guestPlan(localTripId);
  const existing = readGuest(localTripId);
  const body = existing?.token ? { plan, token: existing.token, manageKey: existing.manageKey } : { plan };
  let res = await fetch("/api/guest-share", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (res.status === 404 && existing) {
    // The old link was turned off or expired: make a new one.
    localStorage.removeItem(GUEST_PREFIX + localTripId);
    res = await fetch("/api/guest-share", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ plan }),
    });
  }
  if (!res.ok) throw new Error(await readError(res));
  const data = await res.json();
  const saved = {
    token: data.token,
    manageKey: data.manageKey ?? readGuest(localTripId)?.manageKey,
    expiresAt: data.expiresAt,
    sharedAt: new Date().toISOString(),
  };
  localStorage.setItem(GUEST_PREFIX + localTripId, JSON.stringify(saved));
  return { token: saved.token, url: shareLinkUrl(saved.token), guest: true, expiresAt: saved.expiresAt };
}

// Turns this trip's guest link off.
export async function revokeGuestShare(localTripId) {
  const g = readGuest(localTripId);
  if (!g?.token) return;
  const res = await fetch("/api/guest-share", {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token: g.token, manageKey: g.manageKey }),
  });
  if (!res.ok) throw new Error(await readError(res));
  localStorage.removeItem(GUEST_PREFIX + localTripId);
}

// After signing in: every guest link made in this browser for a trip that's
// now in the account becomes a live link with the same address. Safe to
// call often; does nothing when there's nothing to move.
export async function claimGuestShares() {
  const keys = Object.keys(localStorage).filter((k) => k.startsWith(GUEST_PREFIX));
  for (const key of keys) {
    const localTripId = key.slice(GUEST_PREFIX.length);
    const g = readGuest(localTripId);
    const tripId = accountTripId(localTripId);
    if (!g?.token || !tripId) continue;
    try {
      const res = await fetch("/api/guest-share/claim", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: g.token, manageKey: g.manageKey, tripId }),
      });
      // Done, or the guest link is gone anyway: stop trying.
      if (res.ok || res.status === 404) localStorage.removeItem(key);
    } catch {
      // Offline: try again after the next sync.
    }
  }
}

// The shared plan, or null if the link is wrong or turned off:
// { trip: { id, title, destination, place_id, start_date, end_date,
//           activity_profile },
//   owner: { username, display_name, avatar_url },
//   days:  [{ day, start_time }], (never where the day starts: that's
//             often where they're staying)
//   items: [{ id, day, position, place_id, name, category, time_block,
//             fixed_time, lat, lng, place }] }
// Turn items into stops with rowToStop() from lib/sync.js.
// Guest links come back the same way, with `guest: true`, `owner: null` and
// `updated_at` (when the copy was made: "Shared on Dec 20").
export async function tripByShareLink(supabase, token) {
  if (!TOKEN.test(token ?? "")) return null;
  const live = await supabase.rpc("trip_by_share_link", { p_token: token });
  if (live.error) throw live.error;
  if (live.data) return live.data;
  const guest = await supabase.rpc("guest_share_by_token", { p_token: token });
  if (guest.error) throw guest.error;
  return guest.data ?? null;
}

"use client";

// View-only links to a trip's day-by-day plan: anyone with the link can see
// the destination, dates, starting points and stops, without signing in and
// even when the trip is private. Never the budget, checklist or other trip
// data; booking details and notes on stops are left out. The owner can turn
// a link off at any time.
//
//   const { url } = await createShareLink(supabase, trip.id);   // owner
//   const plan = await tripByShareLink(supabase, token);        // anyone
//
// Pages: the link points at /t/<token>, which reads the plan with
// tripByShareLink() (works signed out).

import { pushTripNow } from "@/lib/sync";

const TOKEN = /^[0-9a-f]{32}$/;

export function shareLinkUrl(token, origin = typeof window !== "undefined" ? window.location.origin : "") {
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

// The shared plan, or null if the link is wrong or turned off:
// { trip: { id, title, destination, place_id, start_date, end_date,
//           activity_profile },
//   owner: { username, display_name, avatar_url },
//   days:  [{ day, start_place, start_time }],
//   items: [{ id, day, position, place_id, name, category, time_block,
//             fixed_time, lat, lng, place }] }
// Turn items into stops with rowToStop() from lib/sync.js.
export async function tripByShareLink(supabase, token) {
  if (!TOKEN.test(token ?? "")) return null;
  const { data, error } = await supabase.rpc("trip_by_share_link", { p_token: token });
  if (error) throw error;
  return data ?? null;
}

"use client";

// Sharing a trip with fellow travelers, Google Docs style. The owner invites
// people with a link and a role:
//
//   viewer     sees the trip and its live updates
//   suggester  sees it and suggests changes (add / edit / remove a stop, or
//              a comment) that the owner or an editor accepts or declines
//   editor     changes it directly, like the owner
//
// Only signed-in owners invite; accepting needs an account. (Signed-out
// people share view-only links instead.) Trips shared with you show up in
// your trips automatically (lib/sync.js) with `sharedRole` set; use
// roleOf(trip) to decide what a page lets the person do. To leave a shared
// trip, delete it from your trips (deleteTrip): that removes you from it.
//
// Ids: functions here take the trip's id in the account (`tripId`), which
// is trip.accountId for a shared trip, and accountTripId(localId) for your
// own synced trip. createInvite() takes the local id and saves the trip
// first.

import {
  pushTripNow,
  requestSync,
  isSharedTripId,
  roleOf,
  accountTripId,
  localTripIdFor,
  accountStopId,
  SYNCED_EVENT,
} from "@/lib/sync";
import { newChannel } from "@/lib/supabase/channel";
import { sendDueEmails } from "@/lib/notifications";

export { roleOf, isSharedTripId, accountTripId, localTripIdFor, accountStopId };

export const ROLES = ["viewer", "suggester", "editor"];
export const ROLE_LABELS = { viewer: "Can view", suggester: "Can suggest", editor: "Can edit" };

const TOKEN = /^[0-9a-f]{32}$/;
const PROFILE = "id, display_name, username, avatar_url";

export const canEdit = (trip) => ["owner", "editor"].includes(roleOf(trip));
export const canSuggest = (trip) => ["owner", "editor", "suggester"].includes(roleOf(trip));

function fail(error) {
  if (error) throw error;
}

// ── Invites ──────────────────────────────────────────────────────────────

export function inviteUrl(token, origin = (typeof window !== "undefined" && window.location?.origin) || "") {
  return `${origin}/join/${token}`;
}

// Owner, signed in. Saves the trip to the account first.
// → { token, url, role, expiresAt, maxUses }
export async function createInvite(supabase, localTripId, role, { maxUses = null, expiresInDays = 14 } = {}) {
  if (!ROLES.includes(role)) throw new Error(`Unknown role "${role}"`);
  const tripId = await pushTripNow(supabase, localTripId);
  const days = Math.min(Math.max(Math.round(expiresInDays), 1), 90);
  const { data, error } = await supabase
    .from("trip_invites")
    .insert({
      trip_id: tripId,
      role,
      max_uses: maxUses,
      expires_at: new Date(Date.now() + days * 86400000).toISOString(),
    })
    .select("token, role, expires_at, max_uses")
    .single();
  fail(error);
  return { token: data.token, url: inviteUrl(data.token), role: data.role, expiresAt: data.expires_at, maxUses: data.max_uses };
}

// The trip's invites that still work: [{ token, url, role, expiresAt, uses, maxUses }].
export async function listInvites(supabase, tripId) {
  const { data, error } = await supabase
    .from("trip_invites")
    .select("token, role, expires_at, uses, max_uses, created_at")
    .eq("trip_id", tripId)
    .is("revoked_at", null)
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false });
  fail(error);
  return (data ?? [])
    .filter((i) => i.max_uses == null || i.uses < i.max_uses)
    .map((i) => ({ token: i.token, url: inviteUrl(i.token), role: i.role, expiresAt: i.expires_at, uses: i.uses, maxUses: i.max_uses }));
}

export async function revokeInvite(supabase, token) {
  const { error } = await supabase.from("trip_invites").update({ revoked_at: new Date().toISOString() }).eq("token", token);
  fail(error);
}

// For the /join/<token> page, works signed out:
// { valid, reason: null | "revoked" | "expired" | "used_up", role, expiresAt,
//   trip: { id, title, destination, start_date, end_date },
//   owner: { display_name, username, avatar_url } }
// or null for a link that doesn't exist.
export async function previewInvite(supabase, token) {
  if (!TOKEN.test(token ?? "")) return null;
  const { data, error } = await supabase.rpc("invite_preview", { p_token: token });
  fail(error);
  if (!data) return null;
  return { ...data, expiresAt: data.expires_at };
}

// Signed in. Joins the trip and returns its account id; the trip then syncs
// into this browser (wait for it with waitForTrip). Throws with a readable
// message if the link no longer works.
export async function acceptInvite(supabase, token) {
  const { data, error } = await supabase.rpc("accept_invite", { p_token: token });
  fail(error);
  requestSync();
  sendDueEmails(); // tells the owner
  return data;
}

// Resolves with this browser's id for an account trip once it has synced
// here (e.g. right after accepting an invite), or null after `timeoutMs`.
export function waitForTrip(tripId, timeoutMs = 10_000) {
  const found = localTripIdFor(tripId);
  if (found || typeof window === "undefined") return Promise.resolve(found);
  return new Promise((resolve) => {
    const done = (id) => {
      window.removeEventListener(SYNCED_EVENT, check);
      clearTimeout(timer);
      resolve(id);
    };
    const check = () => {
      const id = localTripIdFor(tripId);
      if (id) done(id);
    };
    const timer = setTimeout(() => done(localTripIdFor(tripId)), timeoutMs);
    window.addEventListener(SYNCED_EVENT, check);
  });
}

// ── People on a trip ─────────────────────────────────────────────────────

// Everyone on the trip (any member can see this):
// { owner: { id, display_name, username, avatar_url },
//   members: [{ user_id, role, created_at, profile }] }
export async function listMembers(supabase, tripId) {
  const [trip, members] = await Promise.all([
    supabase.from("trips").select(`owner:profiles!trips_owner_id_fkey(${PROFILE})`).eq("id", tripId).maybeSingle(),
    supabase
      .from("trip_members")
      .select(`user_id, role, created_at, profile:profiles!trip_members_user_id_fkey(${PROFILE})`)
      .eq("trip_id", tripId)
      .order("created_at"),
  ]);
  fail(trip.error);
  fail(members.error);
  return { owner: trip.data?.owner ?? null, members: members.data ?? [] };
}

// Owner only.
export async function setMemberRole(supabase, tripId, userId, role) {
  if (!ROLES.includes(role)) throw new Error(`Unknown role "${role}"`);
  const { error } = await supabase.from("trip_members").update({ role }).eq("trip_id", tripId).eq("user_id", userId);
  fail(error);
}

// Owner only (to leave a trip yourself, delete it from your trips).
export async function removeMember(supabase, tripId, userId) {
  const { error } = await supabase.from("trip_members").delete().eq("trip_id", tripId).eq("user_id", userId);
  fail(error);
}

// ── Suggestions ──────────────────────────────────────────────────────────

// Suggesters, editors and the owner. One of:
//   { kind: "add_stop", day: "2027-01-10", stop: {…stop object…}, position?, message? }
//   { kind: "edit_stop", itemId, changes: { note?, timeBlock?, fixedTime?, name? }, message? }
//   { kind: "remove_stop", itemId, message? }
//   { kind: "comment", day?, message }
// itemId: accountStopId(localTripId, dateKey, index) for the stop on screen.
export async function suggest(supabase, tripId, { kind, day = null, itemId = null, stop, position, changes, message = null }) {
  const payload =
    kind === "add_stop" ? { stop, ...(Number.isInteger(position) ? { position } : {}) }
    : kind === "edit_stop" ? { changes }
    : {};
  const { data, error } = await supabase
    .from("trip_suggestions")
    .insert({ trip_id: tripId, kind, day, item_id: itemId, payload, message })
    .select("id")
    .single();
  fail(error);
  sendDueEmails(); // tells the owner and editors
  return data.id;
}

// [{ id, kind, day, item_id, payload, message, status, created_at, decided_at,
//    author: { id, display_name, username, avatar_url } }], newest first.
// status: "pending" (default), "accepted", "declined" or "all".
export async function listSuggestions(supabase, tripId, { status = "pending" } = {}) {
  let q = supabase
    .from("trip_suggestions")
    .select(`id, kind, day, item_id, payload, message, status, created_at, decided_at, author:profiles!trip_suggestions_author_id_fkey(${PROFILE})`)
    .eq("trip_id", tripId)
    .order("created_at", { ascending: false });
  if (status !== "all") q = q.eq("status", status);
  const { data, error } = await q;
  fail(error);
  return data ?? [];
}

// Owner or editor. Accepting applies the change to the trip, which then
// syncs to everyone. → { status, item_id }
export async function decideSuggestion(supabase, id, accept) {
  const { data, error } = await supabase.rpc("decide_suggestion", { p_id: id, p_accept: Boolean(accept) });
  fail(error);
  requestSync();
  sendDueEmails(); // tells the author
  return data;
}

// The author, while it's still pending.
export async function withdrawSuggestion(supabase, id) {
  const { error } = await supabase.from("trip_suggestions").delete().eq("id", id);
  fail(error);
}

// Calls onChange() whenever a suggestion on the trip is added, decided or
// withdrawn. Returns a function that stops watching.
export function watchSuggestions(supabase, tripId, onChange) {
  if (typeof supabase.channel !== "function") return () => {};
  const ch = newChannel(supabase, `suggestions:${tripId}`)
    .on("postgres_changes", { event: "*", schema: "public", table: "trip_suggestions", filter: `trip_id=eq.${tripId}` }, () => onChange())
    .subscribe();
  return () => supabase.removeChannel?.(ch);
}

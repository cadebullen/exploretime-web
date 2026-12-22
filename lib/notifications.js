"use client";

// Notifications and account settings (supabase/migrations/…_notifications_settings_reports.sql).
//
// The database writes notifications itself when something happens:
//   suggestion          someone suggested a change to your trip (owner, editors)
//   suggestion_decided  your suggestion was accepted or declined (data.accepted)
//   member_joined       someone joined your trip with an invite (data.role)
//   follow, like, comment
// Each has { id, kind, actor: {id, display_name, username, avatar_url} | null,
// trip_id, post_id, data: { trip?, message?, comment?, … }, read_at, created_at }.
// Unread ones are also emailed if the person wants (emailSettings below),
// unless they read them in the app first.

import { newChannel } from "@/lib/supabase/channel";

const PROFILE = "id, display_name, username, avatar_url";

export const NOTIFICATION_KINDS = [
  ["suggestion", "Suggestions on your trips"],
  ["suggestion_decided", "Answers to your suggestions"],
  ["member_joined", "People joining your trips"],
  ["comment", "Comments on your posts"],
  ["follow", "New followers"],
  ["like", "Likes on your posts"],
];

// Newest first. `before`: created_at of the last one shown, for "Show more".
export async function listNotifications(supabase, { limit = 30, before = null, unreadOnly = false } = {}) {
  let q = supabase
    .from("notifications")
    .select(`id, kind, trip_id, post_id, data, read_at, created_at, actor:profiles!notifications_actor_id_fkey(${PROFILE})`)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (before) q = q.lt("created_at", before);
  if (unreadOnly) q = q.is("read_at", null);
  const { data, error } = await q;
  if (error) throw error;
  return data;
}

export async function unreadCount(supabase) {
  const { count, error } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .is("read_at", null);
  if (error) throw error;
  return count ?? 0;
}

// ids: one id, a list, or "all".
export async function markRead(supabase, ids = "all") {
  let q = supabase.from("notifications").update({ read_at: new Date().toISOString() }).is("read_at", null);
  if (ids !== "all") q = q.in("id", [].concat(ids));
  else q = q.not("id", "is", null);
  const { error } = await q;
  if (error) throw error;
}

export async function clearNotification(supabase, id) {
  const { error } = await supabase.from("notifications").delete().eq("id", id);
  if (error) throw error;
}

// Calls onChange() when a notification arrives or changes. Returns stop().
export function watchNotifications(supabase, userId, onChange) {
  const channel = newChannel(supabase, `notifications:${userId}`)
    .on("postgres_changes", { event: "*", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` }, () => onChange())
    .subscribe();
  return () => supabase.removeChannel(channel);
}

// Where a notification should take you.
export function notificationHref(n, localTripIdFor = (id) => id) {
  if (n.trip_id) {
    const local = localTripIdFor(n.trip_id);
    return `/trips/${encodeURIComponent(local)}/day/1`;
  }
  if (n.post_id) return `/community#post-${n.post_id}`;
  if (n.kind === "follow" && n.actor?.username) return `/u/${n.actor.username}`;
  return "/notifications";
}

// ── Settings ────────────────────────────────────────────────────────────

const EMAIL_DEFAULTS = { enabled: true, suggestion: true, suggestion_decided: true, member_joined: true, comment: true, follow: false, like: false };

// { email: {enabled, suggestion, …} (defaults filled in), prefs: {…}, defaultVisibility }
export async function getSettings(supabase) {
  const { data, error } = await supabase.from("user_settings").select("email, prefs, default_visibility").maybeSingle();
  if (error) throw error;
  return {
    email: { ...EMAIL_DEFAULTS, ...(data?.email ?? {}) },
    prefs: data?.prefs ?? {},
    defaultVisibility: data?.default_visibility ?? "private",
  };
}

// Pass only what changed: { email?, prefs?, defaultVisibility? }. email and
// prefs are merged into what's saved. Saves run one at a time: each reads the
// settings and writes them all back, so two at once would undo each other.
let lastSave = Promise.resolve();

export function saveSettings(supabase, userId, changes) {
  const save = lastSave.then(() => writeSettings(supabase, userId, changes));
  lastSave = save.catch(() => {});
  return save;
}

async function writeSettings(supabase, userId, { email, prefs, defaultVisibility } = {}) {
  const now = await getSettings(supabase);
  const row = {
    user_id: userId,
    email: { ...now.email, ...(email ?? {}) },
    prefs: { ...now.prefs, ...(prefs ?? {}) },
    default_visibility: defaultVisibility ?? now.defaultVisibility,
  };
  const { error } = await supabase.from("user_settings").upsert(row, { onConflict: "user_id" });
  if (error) throw error;
  return { email: row.email, prefs: row.prefs, defaultVisibility: row.default_visibility };
}

// Asks the server to send any notification emails that are due. Fire and
// forget; called after actions that notify someone.
export function sendDueEmails() {
  if (typeof fetch === "undefined") return;
  fetch("/api/notifications/flush", { method: "POST", keepalive: true }).catch(() => {});
}

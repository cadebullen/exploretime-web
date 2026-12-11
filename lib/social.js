// Reads and writes for the social side of ExploreTime: profiles, follows,
// public trips, reviews and the community feed. Every function takes the
// supabase client from useAuth(); row-level security decides what each
// person can see and change.

const PROFILE_FIELDS = "id, username, display_name, avatar_url, bio, home_city, interests, created_at";

export const VISIBILITY = [
  ["private", "Only me"],
  ["followers", "People who follow me"],
  ["public", "Everyone"],
];

// Friendly text for database errors people can actually cause.
export function friendlyError(error) {
  if (!error) return null;
  if (error.code === "23505") return "That username is taken. Try another one.";
  if (error.code === "23514") return "One of those values isn't allowed. Check the lengths and the username format.";
  if (error.code === "42501" || error.status === 401 || error.status === 403) return "You need to be signed in to do that.";
  return "Something went wrong saving that. Try again in a moment.";
}

export const USERNAME_RE = /^[a-zA-Z0-9_]{3,30}$/;

export function displayName(profile) {
  return profile?.display_name || (profile?.username ? `@${profile.username}` : "Traveler");
}

// ── Profiles ─────────────────────────────────────────────────────────────

export async function getProfile(sb, { id, username }) {
  let q = sb.from("profiles").select(PROFILE_FIELDS);
  q = id ? q.eq("id", id) : q.ilike("username", username);
  const { data, error } = await q.maybeSingle();
  if (error) throw error;
  return data;
}

export async function updateProfile(sb, id, fields) {
  const clean = {
    username: fields.username?.trim() || null,
    display_name: fields.display_name?.trim() || null,
    bio: fields.bio?.trim() || null,
    home_city: fields.home_city?.trim() || null,
    interests: fields.interests ?? [],
  };
  if (clean.username && !USERNAME_RE.test(clean.username)) {
    return { error: "Usernames are 3 to 30 letters, numbers or underscores." };
  }
  const { data, error } = await sb.from("profiles").update(clean).eq("id", id).select(PROFILE_FIELDS).single();
  return error ? { error: friendlyError(error) } : { data };
}

export async function getProfilesByIds(sb, ids) {
  const unique = [...new Set(ids.filter(Boolean))];
  if (!unique.length) return {};
  const { data, error } = await sb.from("profiles").select(PROFILE_FIELDS).in("id", unique);
  if (error) throw error;
  return Object.fromEntries((data ?? []).map((p) => [p.id, p]));
}

// ── Follows ──────────────────────────────────────────────────────────────

export async function followCounts(sb, id) {
  const [followers, following] = await Promise.all([
    sb.from("follows").select("follower_id", { count: "exact", head: true }).eq("followee_id", id),
    sb.from("follows").select("followee_id", { count: "exact", head: true }).eq("follower_id", id),
  ]);
  return { followers: followers.count ?? 0, following: following.count ?? 0 };
}

export async function isFollowing(sb, me, them) {
  if (!me || me === them) return false;
  const { data } = await sb.from("follows").select("followee_id").eq("follower_id", me).eq("followee_id", them).maybeSingle();
  return Boolean(data);
}

export async function setFollowing(sb, me, them, follow) {
  const { error } = follow
    ? await sb.from("follows").insert({ follower_id: me, followee_id: them })
    : await sb.from("follows").delete().eq("follower_id", me).eq("followee_id", them);
  if (error && error.code !== "23505") throw error;
}

// ── Trips others can see ─────────────────────────────────────────────────

const TRIP_FIELDS = "id, owner_id, title, destination, place_id, start_date, end_date, visibility, created_at";

export async function tripsBy(sb, ownerId) {
  const { data, error } = await sb.from("trips").select(TRIP_FIELDS).eq("owner_id", ownerId).neq("visibility", "private").order("start_date", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function getSharedTrip(sb, id) {
  const [{ data: trip, error }, { data: items }, { data: days }] = await Promise.all([
    sb.from("trips").select(TRIP_FIELDS).eq("id", id).maybeSingle(),
    sb.from("trip_items").select("*").eq("trip_id", id).order("day").order("position"),
    sb.from("trip_days").select("*").eq("trip_id", id),
  ]);
  if (error) throw error;
  return trip ? { trip, items: items ?? [], days: days ?? [] } : null;
}

// ── Reviews ──────────────────────────────────────────────────────────────

export async function reviewsFor(sb, tripId) {
  const { data, error } = await sb.from("reviews").select("*").eq("trip_id", tripId);
  if (error) throw error;
  return data ?? [];
}

// One review per person per stop (itemId) or for the whole plan (no itemId).
export async function saveReview(sb, me, { tripId, itemId = null, rating, body = null }) {
  let q = sb.from("reviews").select("id").eq("author_id", me).eq("trip_id", tripId);
  q = itemId ? q.eq("trip_item_id", itemId) : q.is("trip_item_id", null);
  const { data: existing } = await q.maybeSingle();
  const { error } = existing
    ? await sb.from("reviews").update({ rating, body }).eq("id", existing.id)
    : await sb.from("reviews").insert({ author_id: me, trip_id: tripId, trip_item_id: itemId, rating, body });
  if (error) throw error;
}

// Average rating and count, leaving out the trip owner's own reviews.
export function summarize(reviews, ownerId) {
  const counted = reviews.filter((r) => r.author_id !== ownerId);
  const plan = counted.filter((r) => !r.trip_item_id);
  const byItem = {};
  for (const r of counted.filter((x) => x.trip_item_id)) (byItem[r.trip_item_id] ??= []).push(r.rating);
  const avg = (list) => (list.length ? Math.round((list.reduce((a, b) => a + b, 0) / list.length) * 10) / 10 : null);
  return {
    plan: { avg: avg(plan.map((r) => r.rating)), count: plan.length },
    items: Object.fromEntries(Object.entries(byItem).map(([id, list]) => [id, { avg: avg(list), count: list.length }])),
  };
}

export async function topTrips(sb, limit = 20) {
  const { data, error } = await sb.from("trip_rankings").select("*").gte("review_count", 5).order("score", { ascending: false }).limit(limit);
  if (error) throw error;
  return data ?? [];
}

// ── Community feed ───────────────────────────────────────────────────────

export const POST_TAGS = [
  ["trip", "Trips"],
  ["stay", "Stays"],
  ["food", "Food"],
  ["activity", "Activities"],
];

export async function feed(sb, { tag = null, destination = null, authorIds = null, before = null, limit = 20 } = {}) {
  let q = sb.from("posts").select("*").order("created_at", { ascending: false }).limit(limit);
  if (tag) q = q.contains("tags", [tag]);
  if (destination) q = q.ilike("destination", `%${destination}%`);
  if (authorIds) q = q.in("author_id", authorIds.length ? authorIds : ["00000000-0000-0000-0000-000000000000"]);
  if (before) q = q.lt("created_at", before);
  const { data, error } = await q;
  if (error) throw error;
  const posts = data ?? [];
  if (!posts.length) return [];

  const ids = posts.map((p) => p.id);
  const [{ data: likes }, { data: comments }, profiles, { data: trips }] = await Promise.all([
    sb.from("post_likes").select("post_id, user_id").in("post_id", ids),
    sb.from("post_comments").select("*").in("post_id", ids).order("created_at"),
    getProfilesByIds(sb, posts.map((p) => p.author_id)),
    sb.from("trips").select(TRIP_FIELDS).in("id", posts.map((p) => p.trip_id).filter(Boolean).concat(["00000000-0000-0000-0000-000000000000"])),
  ]);
  const commentAuthors = await getProfilesByIds(sb, (comments ?? []).map((c) => c.author_id));
  return posts.map((p) => ({
    ...p,
    author: profiles[p.author_id] ?? null,
    trip: (trips ?? []).find((t) => t.id === p.trip_id) ?? null,
    likes: (likes ?? []).filter((l) => l.post_id === p.id).map((l) => l.user_id),
    comments: (comments ?? []).filter((c) => c.post_id === p.id).map((c) => ({ ...c, author: commentAuthors[c.author_id] ?? null })),
  }));
}

export async function createPost(sb, me, { body, tripId = null, destination = null, placeId = null, tags = [] }) {
  const { data, error } = await sb
    .from("posts")
    .insert({ author_id: me, body: body.trim(), trip_id: tripId, destination, place_id: placeId, tags })
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

export async function deletePost(sb, id) {
  const { error } = await sb.from("posts").delete().eq("id", id);
  if (error) throw error;
}

export async function setLike(sb, me, postId, like) {
  const { error } = like
    ? await sb.from("post_likes").insert({ post_id: postId, user_id: me })
    : await sb.from("post_likes").delete().eq("post_id", postId).eq("user_id", me);
  if (error && error.code !== "23505") throw error;
}

export async function addComment(sb, me, postId, body) {
  const { data, error } = await sb.from("post_comments").insert({ post_id: postId, author_id: me, body: body.trim() }).select("*").single();
  if (error) throw error;
  return data;
}

export async function deleteComment(sb, id) {
  const { error } = await sb.from("post_comments").delete().eq("id", id);
  if (error) throw error;
}

// ── Notifications: recent activity on your things ────────────────────────

export async function activityFor(sb, me, since) {
  const sinceIso = since ?? new Date(Date.now() - 30 * 86400000).toISOString();
  const { data: myPosts } = await sb.from("posts").select("id, body").eq("author_id", me);
  const postIds = (myPosts ?? []).map((p) => p.id);
  const none = ["00000000-0000-0000-0000-000000000000"];
  const [{ data: follows }, { data: likes }, { data: comments }] = await Promise.all([
    sb.from("follows").select("follower_id, created_at").eq("followee_id", me).gte("created_at", sinceIso),
    sb.from("post_likes").select("post_id, user_id, created_at").in("post_id", postIds.length ? postIds : none).neq("user_id", me).gte("created_at", sinceIso),
    sb.from("post_comments").select("post_id, author_id, body, created_at").in("post_id", postIds.length ? postIds : none).neq("author_id", me).gte("created_at", sinceIso),
  ]);
  const people = await getProfilesByIds(sb, [
    ...(follows ?? []).map((f) => f.follower_id),
    ...(likes ?? []).map((l) => l.user_id),
    ...(comments ?? []).map((c) => c.author_id),
  ]);
  const snippet = (id) => {
    const body = (myPosts ?? []).find((p) => p.id === id)?.body ?? "";
    return body.length > 60 ? `${body.slice(0, 57)}…` : body;
  };
  return [
    ...(follows ?? []).map((f) => ({ id: `f:${f.follower_id}`, kind: "follow", at: f.created_at, who: people[f.follower_id] })),
    ...(likes ?? []).map((l) => ({ id: `l:${l.post_id}:${l.user_id}`, kind: "like", at: l.created_at, who: people[l.user_id], post: snippet(l.post_id) })),
    ...(comments ?? []).map((c) => ({ id: `c:${c.post_id}:${c.created_at}`, kind: "comment", at: c.created_at, who: people[c.author_id], post: snippet(c.post_id), body: c.body })),
  ].sort((a, b) => (a.at < b.at ? 1 : -1));
}

export function timeAgo(iso, now = Date.now()) {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} minute${m === 1 ? "" : "s"} ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hour${h === 1 ? "" : "s"} ago`;
  const d = Math.round(h / 24);
  if (d < 30) return `${d} day${d === 1 ? "" : "s"} ago`;
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

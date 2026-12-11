"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Avatar from "@/components/Avatar";
import PostCard from "@/components/PostCard";
import { useAuth } from "@/components/AuthProvider";
import { INTEREST_OPTIONS } from "@/lib/tripStyle";
import { displayName, followCounts, isFollowing, setFollowing, tripsBy, feed } from "@/lib/social";
import { btnOutline, btnPrimary } from "@/lib/ui";

const CARD_COLORS = ["bg-lagoon", "bg-ink-surface", "bg-berry", "bg-[#2B4A6B]"];
const monthYear = (d) => new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { month: "long", year: "numeric" });
const length = (t) => Math.round((new Date(t.end_date) - new Date(t.start_date)) / 86400000) + 1;

// A traveler's public profile: picture, bio, counts, follow, their shared
// trips and posts. Used by /u/<username> and by your own /profile.
export default function ProfileView({ profile, actions = null }) {
  const { supabase, user } = useAuth();
  const [counts, setCounts] = useState({ followers: 0, following: 0 });
  const [following, setFollowingState] = useState(false);
  const [trips, setTrips] = useState([]);
  const [posts, setPosts] = useState([]);
  const [busy, setBusy] = useState(false);
  const me = user?.id === profile.id;

  useEffect(() => {
    if (!supabase) return;
    followCounts(supabase, profile.id).then(setCounts).catch(() => {});
    tripsBy(supabase, profile.id).then(setTrips).catch(() => {});
    feed(supabase, { authorIds: [profile.id], limit: 10 }).then(setPosts).catch(() => {});
    if (user) isFollowing(supabase, user.id, profile.id).then(setFollowingState);
  }, [supabase, user, profile.id]);

  const toggleFollow = async () => {
    setBusy(true);
    try {
      await setFollowing(supabase, user.id, profile.id, !following);
      setFollowingState(!following);
      setCounts((c) => ({ ...c, followers: c.followers + (following ? -1 : 1) }));
    } finally {
      setBusy(false);
    }
  };

  const interests = INTEREST_OPTIONS.filter((i) => profile.interests?.includes(i.id));

  return (
    <>
      <section className="flex flex-wrap items-center gap-6">
        <Avatar profile={profile} size={112} className="text-4xl" />
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-[clamp(44px,6vw,64px)] font-extrabold leading-none">{displayName(profile)}</h1>
          <p className="mt-2 text-ink-muted">
            {profile.username ? `@${profile.username}. ` : ""}
            {profile.home_city ? `Based in ${profile.home_city}. ` : ""}
            Joined {new Date(profile.created_at).getFullYear()}.
          </p>
          {profile.bio && <p className="mt-2 max-w-[60ch] leading-relaxed">{profile.bio}</p>}
        </div>
        {actions}
        {!me && user && (
          <button type="button" onClick={toggleFollow} disabled={busy} className={following ? btnOutline : btnPrimary}>
            {following ? "Following" : "Follow"}
          </button>
        )}
        {!me && !user && (
          <Link href={`/login?next=${encodeURIComponent(profile.username ? `/u/${profile.username}` : "/community")}`} className={btnPrimary}>
            Log in to follow
          </Link>
        )}
      </section>

      <ul className="mt-8 flex flex-wrap gap-8">
        {[
          [trips.length, trips.length === 1 ? "trip shared" : "trips shared"],
          [posts.length, posts.length === 1 ? "post" : "posts"],
          [counts.followers, counts.followers === 1 ? "follower" : "followers"],
          [counts.following, "following"],
        ].map(([n, l]) => (
          <li key={l}>
            <strong className="block font-display text-4xl font-extrabold">{n}</strong>
            <span className="text-ink-muted">{l}</span>
          </li>
        ))}
      </ul>

      {interests.length > 0 && (
        <div className="mt-6 flex flex-wrap gap-2">
          {interests.map((i) => (
            <span key={i.id} className="rounded-full border border-line bg-surface px-3.5 py-2 text-sm font-semibold">
              {i.label}
            </span>
          ))}
        </div>
      )}

      <h2 className="mt-12 font-display text-[clamp(32px,4.5vw,40px)] font-extrabold">Trips</h2>
      {trips.length ? (
        <div className="mt-4 grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-5">
          {trips.map((t, i) => (
            <Link key={t.id} href={`/community/trip/${t.id}`} className={`block rounded-md p-6 text-[#F1F4F2] no-underline ${CARD_COLORS[i % CARD_COLORS.length]}`}>
              <p className="text-sm">
                {length(t)} day{length(t) === 1 ? "" : "s"}, {monthYear(t.start_date)}
              </p>
              <p className="mt-12 font-display text-5xl font-black uppercase leading-[0.85]">{t.destination.split(",")[0]}</p>
            </Link>
          ))}
        </div>
      ) : (
        <p className="mt-3 text-ink-muted">{me ? "You haven't shared a trip yet. Use Share on a trip's plan." : "No shared trips yet."}</p>
      )}

      <h2 className="mt-12 font-display text-[clamp(32px,4.5vw,40px)] font-extrabold">Posts</h2>
      {posts.length ? (
        <div className="mt-4 max-w-[860px] space-y-5">
          {posts.map((p) => (
            <PostCard key={p.id} post={p} onDeleted={(id) => setPosts((list) => list.filter((x) => x.id !== id))} />
          ))}
        </div>
      ) : (
        <p className="mt-3 text-ink-muted">No posts yet.</p>
      )}
    </>
  );
}

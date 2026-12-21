"use client";

import { useStored } from "@/lib/useClient";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import PageShell from "@/components/PageShell";
import PostCard from "@/components/PostCard";
import CommunityPlaceholder from "@/components/CommunityPlaceholder";
import { useAuth } from "@/components/AuthProvider";
import { POST_TAGS, feed, createPost } from "@/lib/social";
import { getTrips } from "@/lib/storage";
import { shareTrip } from "@/lib/shareTrip";
import { btnOutline, btnPrimary, card, h1, input, label } from "@/lib/ui";

const PAGE = 20;

function Composer({ onPosted }) {
  const { supabase, user } = useAuth();
  const [form, setForm] = useState({ body: "", tag: "trip", tripId: "", destination: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [trips] = useStored(getTrips, [], []);
  const trip = trips.find((t) => t.id === form.tripId);

  const post = async (e) => {
    e.preventDefault();
    if (!form.body.trim()) return setError("Write something first.");
    setBusy(true);
    setError(null);
    try {
      // Attaching a trip shares it with everyone, so others can open it.
      const cloudTripId = trip ? await shareTrip(supabase, user.id, trip.id, "public") : null;
      const created = await createPost(supabase, user.id, {
        body: form.body,
        tripId: cloudTripId,
        destination: trip?.destination ?? (form.destination.trim() || null),
        placeId: trip?.placeId ?? null,
        tags: [form.tag],
      });
      setForm({ body: "", tag: form.tag, tripId: "", destination: "" });
      onPosted(created);
    } catch (err) {
      console.error("[Post]", err?.message);
      setError("Couldn't post that. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form id="composer" onSubmit={post} className={`${card} scroll-mt-28 space-y-4`}>
      <h2 className="text-lg font-bold">Share something</h2>
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="What it's about">
        {POST_TAGS.map(([id, text]) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={form.tag === id}
            onClick={() => setForm({ ...form, tag: id })}
            className={`min-h-11 rounded-full border px-4 font-semibold ${form.tag === id ? "border-marigold bg-marigold text-[#132238]" : "border-line bg-surface"}`}
          >
            {text}
          </button>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="c-trip" className={label}>Attach one of your trips (optional)</label>
          <select id="c-trip" value={form.tripId} onChange={(e) => setForm({ ...form, tripId: e.target.value })} className={input}>
            <option value="">No trip</option>
            {trips.map((t) => (
              <option key={t.id} value={t.id}>{t.destination.split(",")[0]}</option>
            ))}
          </select>
          {trip && <span className="text-sm text-ink-muted">Posting makes this trip&apos;s plan visible to everyone.</span>}
        </div>
        {!trip && (
          <div className="flex flex-col gap-1.5">
            <label htmlFor="c-dest" className={label}>Where (optional)</label>
            <input id="c-dest" value={form.destination} onChange={(e) => setForm({ ...form, destination: e.target.value })} maxLength={200} placeholder="City or country" className={input} />
          </div>
        )}
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="c-body" className={label}>What would you tell a friend going there?</label>
        <textarea id="c-body" rows={4} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} maxLength={4000} className={input} />
      </div>
      {error && <p role="alert" className="font-semibold text-danger">{error}</p>}
      <button type="submit" disabled={busy} className={btnPrimary}>{busy ? "Posting…" : "Post"}</button>
    </form>
  );
}

// The community feed from the design: trips, stays, meals and activities
// that travelers posted, with likes and comments.
export default function CommunityPage() {
  const { configured, supabase, user } = useAuth();
  const [tag, setTag] = useState(null);
  const [scope, setScope] = useState("everyone"); // everyone | following
  const [destination, setDestination] = useState("");
  const [query, setQuery] = useState("");
  // Posts for the current filters; null while they load.
  const filterKey = JSON.stringify([tag, scope, query, user?.id ?? null]);
  const [feedState, setFeedState] = useState({ key: null, posts: null });
  const posts = feedState.key === filterKey ? feedState.posts : null;
  const setPosts = (fn) => setFeedState((st) => ({ key: filterKey, posts: fn(st.key === filterKey ? st.posts : null) }));
  const [more, setMore] = useState(false);
  const [error, setError] = useState(null);
  const [composing, setComposing] = useState(false);

  const load = useCallback(
    (before = null) => {
      if (!supabase) return Promise.resolve();
      const key = filterKey;
      const put = (fn) => setFeedState((st) => ({ key, posts: fn(st.key === key ? st.posts : null) }));
      const authors =
        scope === "following" && user
          ? supabase
              .from("follows")
              .select("followee_id")
              .eq("follower_id", user.id)
              .then(({ data }) => (data ?? []).map((f) => f.followee_id))
          : Promise.resolve(null);
      return authors
        .then((authorIds) => feed(supabase, { tag, destination: query || null, authorIds, before, limit: PAGE }))
        .then((page) => {
          put((list) => (before ? [...(list ?? []), ...page] : page));
          setMore(page.length === PAGE);
          setError(null);
        })
        .catch((err) => {
          console.error("[Feed]", err?.message);
          setError("Couldn't load posts. Try again in a moment.");
          put((list) => list ?? []);
        });
    },
    [supabase, tag, scope, query, user, filterKey],
  );

  useEffect(() => {
    load();
  }, [load]);

  if (!configured) return <CommunityPlaceholder />;

  return (
    <PageShell>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className={h1}>Community</h1>
          <p className="mt-2 text-ink-muted">Trips, stays and meals from travelers who&apos;ve been there.</p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Link href="/top-trips" className={btnOutline}>Top trips</Link>
          {user ? (
            <button type="button" onClick={() => setComposing((c) => !c)} aria-expanded={composing} className={btnPrimary}>
              {composing ? "Close" : "Post"}
            </button>
          ) : (
            <Link href="/login?next=/community" className={btnPrimary}>Log in to post</Link>
          )}
        </div>
      </div>

      {composing && user && (
        <div className="mt-6 max-w-[860px]">
          <Composer
            onPosted={() => {
              setComposing(false);
              load();
            }}
          />
        </div>
      )}

      <div className="mt-6 flex flex-wrap items-center gap-2">
        {[[null, "Everything"], ...POST_TAGS].map(([id, text]) => (
          <button
            key={text}
            type="button"
            aria-pressed={tag === id}
            onClick={() => setTag(id)}
            className={`min-h-11 rounded-full border px-4 font-semibold ${tag === id ? "border-ink-surface bg-ink-surface text-[#F1F4F2]" : "border-line bg-surface"}`}
          >
            {text}
          </button>
        ))}
        {user && (
          <label className="ml-1 flex min-h-11 items-center gap-2 font-semibold">
            <input type="checkbox" checked={scope === "following"} onChange={(e) => setScope(e.target.checked ? "following" : "everyone")} className="h-5 w-5 accent-[var(--lagoon)]" />
            Only people I follow
          </label>
        )}
        <form
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            setQuery(destination.trim());
          }}
          className="flex w-full gap-2 sm:ml-auto sm:w-auto"
        >
          <label htmlFor="c-where" className="sr-only">Destination</label>
          <input id="c-where" type="search" value={destination} onChange={(e) => setDestination(e.target.value)} placeholder="Any destination" className={`${input} sm:w-56`} />
          <button type="submit" className={btnOutline}>Filter</button>
        </form>
      </div>

      <section aria-label="Posts" className="mt-6 max-w-[860px] space-y-5">
        {error && <p role="alert" className="rounded-md bg-marigold-tint px-4 py-3 text-marigold-ink">{error}</p>}
        {posts === null && <p className="text-ink-muted">Loading posts…</p>}
        {posts?.length === 0 && !error && (
          <div className="rounded-md border-2 border-dashed border-field-border px-7 py-8">
            <p className="font-display text-[clamp(32px,4.5vw,40px)] font-extrabold leading-none">Nothing here yet</p>
            <p className="mt-2 text-ink-muted">
              {scope === "following"
                ? "People you follow haven't posted anything that matches."
                : tag || query
                  ? "No posts match these filters."
                  : "Be the first to share a trip or a place you loved."}
            </p>
            <div className="mt-4 flex flex-wrap gap-3">
              {(scope === "following" || tag || query) && (
                <button
                  type="button"
                  onClick={() => {
                    setScope("everyone");
                    setTag(null);
                    setDestination("");
                    setQuery("");
                  }}
                  className={btnOutline}
                >
                  Show everyone&apos;s posts
                </button>
              )}
              {user && (
                <a href="#composer" className="inline-flex min-h-11 items-center rounded-full bg-lagoon px-5 font-bold text-white no-underline">
                  Recommend something
                </a>
              )}
            </div>
          </div>
        )}
        {posts?.map((p) => (
          <PostCard key={p.id} post={p} onDeleted={(id) => setPosts((list) => list.filter((x) => x.id !== id))} />
        ))}
        {more && (
          <button type="button" onClick={() => load(posts[posts.length - 1].created_at)} className={btnOutline}>
            Show older posts
          </button>
        )}
      </section>
    </PageShell>
  );
}

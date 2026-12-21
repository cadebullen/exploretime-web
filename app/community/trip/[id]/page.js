"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import PageShell from "@/components/PageShell";
import Avatar from "@/components/Avatar";
import Stars from "@/components/Stars";
import { useAuth } from "@/components/AuthProvider";
import { getSharedTrip, getProfile, reviewsFor, saveReview, summarize, displayName, getProfilesByIds, timeAgo } from "@/lib/social";
import { copySharedTrip } from "@/lib/copyTrip";
import { dayPath } from "@/lib/storage";
import { btnPrimary, card, h2, input, label } from "@/lib/ui";

const fmtDay = (d) => new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
const isoToday = (n = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};

// Someone's shared trip, rated stop by stop: open it, rate it, copy it.
export default function SharedTripPage() {
  const { id } = useParams();
  const router = useRouter();
  const { configured, supabase, user } = useAuth();
  const [data, setData] = useState(undefined);
  const [owner, setOwner] = useState(null);
  const [reviews, setReviews] = useState([]);
  const [authors, setAuthors] = useState({});
  const [copyDate, setCopyDate] = useState(isoToday(30));
  const [planNote, setPlanNote] = useState("");
  const [message, setMessage] = useState(null);

  useEffect(() => {
    if (!supabase) return;
    getSharedTrip(supabase, id)
      .then(async (d) => {
        setData(d);
        if (!d) return;
        setOwner(await getProfile(supabase, { id: d.trip.owner_id }));
        const r = await reviewsFor(supabase, id);
        setReviews(r);
        setAuthors(await getProfilesByIds(supabase, r.map((x) => x.author_id)));
      })
      .catch(() => setData(null));
  }, [supabase, id]);

  const summary = useMemo(() => summarize(reviews, data?.trip.owner_id), [reviews, data]);
  const mine = (itemId) => reviews.find((r) => r.author_id === user?.id && (r.trip_item_id ?? null) === itemId);
  // Your own note on the plan fills the box when reviews (re)load.
  const [noteFrom, setNoteFrom] = useState(null);
  if (noteFrom !== reviews) {
    setNoteFrom(reviews);
    setPlanNote(mine(null)?.body ?? "");
  }

  if (!configured || data === null) {
    return (
      <PageShell width="max-w-[760px]">
        <h1 className="font-display text-5xl font-extrabold">This trip isn&apos;t available</h1>
        <p className="mt-3 text-ink-muted">It may be private, or it was deleted.</p>
        <Link href="/community" className={`${btnPrimary} mt-5`}>Back to Community</Link>
      </PageShell>
    );
  }
  if (!data) return <PageShell><p className="text-ink-muted">Loading the trip…</p></PageShell>;

  const { trip, items } = data;
  const isOwner = user?.id === trip.owner_id;
  const canRate = user && !isOwner;
  const city = trip.destination.split(",")[0];
  const length = Math.round((new Date(trip.end_date) - new Date(trip.start_date)) / 86400000) + 1;
  const byDay = {};
  for (const it of items) (byDay[it.day] ??= []).push(it);
  const dayList = Object.keys(byDay).sort();

  const rate = async (itemId, rating, body = null) => {
    if (!rating) return;
    try {
      await saveReview(supabase, user.id, { tripId: trip.id, itemId, rating, body });
      setReviews(await reviewsFor(supabase, trip.id));
      setMessage(itemId ? null : "Thanks. Your review is saved.");
    } catch {
      setMessage("Couldn't save that rating. Try again.");
    }
  };

  const copy = () => {
    const local = copySharedTrip(data, copyDate);
    router.push(dayPath(local, 1));
  };

  const planReviews = reviews.filter((r) => !r.trip_item_id && r.author_id !== trip.owner_id && r.body);

  return (
    <PageShell>
      <Link href="/community" className="font-semibold text-link">Back to Community</Link>
      <div className="mt-4 flex flex-wrap items-end justify-between gap-5">
        <div>
          <h1 className="font-display text-[clamp(64px,10vw,120px)] font-black uppercase leading-[0.8]">{city}</h1>
          <p className="mt-3 flex flex-wrap items-center gap-2 text-lg">
            {length} day{length === 1 ? "" : "s"} in {new Date(`${trip.start_date}T12:00:00`).toLocaleDateString("en-US", { month: "long", year: "numeric" })} by
            {owner?.username ? <Link href={`/u/${owner.username}`} className="font-bold text-link">{displayName(owner)}</Link> : <strong>{displayName(owner)}</strong>}.
            {summary.plan.count ? ` Plan rated ${summary.plan.avg} by ${summary.plan.count} traveler${summary.plan.count === 1 ? "" : "s"}.` : " No ratings yet."}
          </p>
        </div>
        {isOwner && <p className="rounded-full bg-lagoon-tint px-4 py-2 font-semibold text-lagoon-deep">Your trip, shared with {trip.visibility === "public" ? "everyone" : "your followers"}</p>}
      </div>

      <div className="mt-10 flex flex-wrap items-start gap-10">
        <section className="min-w-0 flex-[999_1_560px]">
          <h2 className="font-display text-[clamp(32px,4.5vw,40px)] font-extrabold leading-tight">The plan, rated stop by stop</h2>
          {canRate && <p className="text-ink-muted">Been there? Rate the stops you went to.</p>}
          {dayList.length === 0 && <p className="mt-4 text-ink-muted">This trip has no stops yet.</p>}
          <ol className="mt-4 space-y-6">
            {dayList.map((day, i) => (
              <li key={day} className={card}>
                <p className="text-sm text-ink-muted">Day {Math.round((new Date(day) - new Date(trip.start_date)) / 86400000) + 1 || i + 1}, {fmtDay(day)}</p>
                <ul className="mt-2">
                  {byDay[day].map((it) => {
                    const s = summary.items[it.id];
                    return (
                      <li key={it.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-2.5 last:border-0">
                        <span className="min-w-0">
                          <strong className="block">{it.name}</strong>
                          <span className="text-sm text-ink-muted">
                            {it.time_block ?? ""}
                            {s ? `. Rated ${s.avg} by ${s.count}` : ""}
                          </span>
                        </span>
                        {canRate ? (
                          <Stars value={mine(it.id)?.rating ?? 0} onChange={(n) => rate(it.id, n)} label={`Rate ${it.name}`} size={22} />
                        ) : s ? (
                          <Stars value={s.avg} size={20} />
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </li>
            ))}
          </ol>
        </section>

        <aside className="flex min-w-0 flex-[1_1_320px] flex-col gap-5">
          <div className={card}>
            <h2 className={h2}>How this trip rates</h2>
            <p className="mt-3 font-display text-6xl font-extrabold">{summary.plan.avg ?? "–"}</p>
            <p className="text-ink-muted">
              The plan overall, {summary.plan.count} review{summary.plan.count === 1 ? "" : "s"}
            </p>
          </div>

          {canRate && (
            <form
              className={`${card} space-y-3`}
              onSubmit={(e) => {
                e.preventDefault();
                rate(null, mine(null)?.rating || 0, planNote.trim() || null);
              }}
            >
              <h2 className={h2}>Rate the whole plan</h2>
              <Stars value={mine(null)?.rating ?? 0} onChange={(n) => rate(null, n, planNote.trim() || null)} label="Rate the whole plan" size={30} />
              <label htmlFor="pr-note" className={`${label} block`}>What would you tell someone following it? (optional)</label>
              <textarea id="pr-note" rows={3} value={planNote} onChange={(e) => setPlanNote(e.target.value)} maxLength={4000} className={input} />
              <button type="submit" disabled={!mine(null)?.rating} className={`${btnPrimary} w-full`}>Save review</button>
              {message && <p role="status" className="text-sm font-semibold text-lagoon-deep">{message}</p>}
            </form>
          )}
          {!user && (
            <p className={card}>
              <Link href={`/login?next=/community/trip/${trip.id}`} className="font-semibold text-link">Log in</Link> to rate this trip.
            </p>
          )}

          <div className={`${card} space-y-3`}>
            <h2 className={h2}>Copy to my trips</h2>
            <p className="text-ink-muted">You get every stop on the same days. Bookings and notes aren&apos;t copied.</p>
            <label htmlFor="copy-start" className={`${label} block`}>Your first day</label>
            <input id="copy-start" type="date" min={isoToday()} value={copyDate} onChange={(e) => setCopyDate(e.target.value)} className={input} />
            <button type="button" onClick={copy} disabled={!copyDate} className={`${btnPrimary} w-full`}>Copy this trip</button>
          </div>

          {planReviews.length > 0 && (
            <div className={card}>
              <h2 className={h2}>What travelers said</h2>
              <ul className="mt-2 space-y-4">
                {planReviews.map((r) => (
                  <li key={r.id} className="flex gap-2.5">
                    <Avatar profile={authors[r.author_id]} size={32} />
                    <div>
                      <p className="text-sm">
                        <strong>{displayName(authors[r.author_id])}</strong> <span className="text-ink-muted">{timeAgo(r.updated_at)}</span>
                      </p>
                      <Stars value={r.rating} size={16} />
                      <p className="mt-1 leading-relaxed">{r.body}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </aside>
      </div>
    </PageShell>
  );
}

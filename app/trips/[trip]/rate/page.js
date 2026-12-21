"use client";

import { useStored } from "@/lib/useClient";
import { useEffect, useState, useMemo } from "react";
import { useParams, useRouter } from "next/navigation";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import Link from "next/link";
import { useAuth } from "@/components/AuthProvider";
import { shareTrip } from "@/lib/shareTrip";
import { createPost } from "@/lib/social";
import { getTripData, saveTripData } from "@/lib/storage";
import { useTripPage } from "@/lib/useTripPage";
import { tripDays, shortDate } from "@/lib/tripPlan";
import { btnPrimary, card, h2, input } from "@/lib/ui";

function Stars({ value, onChange, label, size = 28 }) {
  return (
    <span className="flex" role="group" aria-label={label}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          aria-label={`${n} star${n === 1 ? "" : "s"}`}
          aria-pressed={value === n}
          onClick={() => onChange(value === n ? 0 : n)}
          className="flex h-11 w-11 items-center justify-center"
        >
          <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill={n <= value ? "var(--marigold)" : "none"} stroke={n <= value ? "var(--marigold)" : "var(--field-border)"} strokeWidth="1.8" strokeLinejoin="round">
            <path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z" />
          </svg>
        </button>
      ))}
    </span>
  );
}

// The design's "Rate a past trip": the trip overall, then every stop you
// planned. Ratings are saved with the trip; sharing them needs Community.
export default function RateTripPage() {
  const router = useRouter();
  const data = useTripPage();
  const [r, setR] = useStored(() => (data ? getTripData(data.trip, "ratings", { overall: 0, note: "", stops: {} }) : null), [data?.trip], null);
  const params = useParams();
  const { configured, supabase, user } = useAuth();
  const [postIt, setPostIt] = useState(false);
  const [posting, setPosting] = useState(false);
  const [postError, setPostError] = useState(null);
  const days = useMemo(() => (data ? tripDays(data.trip) : []), [data]);
  if (!data || !r) return null;
  const { trip } = data;
  const city = trip.destination.split(",")[0];
  const stops = days.flatMap((d) => d.stops);
  const rated = stops.filter((s) => r.stops[s.id]).length;
  const update = (next) => {
    setR(next);
    saveTripData(trip, "ratings", next);
  };
  const first = new Date(trip.startDate);
  const last = new Date(trip.endDate);

  return (
    <div className="flex min-h-screen flex-col bg-paper font-sans text-ink">
      <Navbar />
      <section className="bg-berry text-[#F1F4F2]">
        <div className="mx-auto max-w-[1280px] min-[1800px]:max-w-[1600px] px-4 sm:px-8 pb-8 pt-9">
          <p className="text-lg">
            {first.toLocaleDateString("en-US", { month: "short", day: "numeric" })} to{" "}
            {last.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
          </p>
          <p className="mt-2 font-display text-[clamp(56px,8vw,88px)] font-black uppercase leading-[0.8]">{city}</p>
        </div>
      </section>
      <main className="mx-auto flex w-full max-w-[1280px] min-[1800px]:max-w-[1600px] flex-wrap items-start gap-12 px-4 sm:px-8 pb-20 pt-10">
        <div className="min-w-0 flex-[999_1_560px]">
          <h1 className="font-display text-[clamp(44px,6vw,64px)] font-extrabold leading-none">How was it?</h1>
          <p className="mt-3 max-w-[60ch] leading-relaxed text-ink-muted">
            Rate what you did. Skip anything you don&apos;t remember. Your ratings
            are saved with this trip.
          </p>

          <fieldset className={`${card} mt-6`}>
            <legend className="sr-only">The trip overall</legend>
            <p className={h2}>The trip overall</p>
            <Stars value={r.overall} onChange={(n) => update({ ...r, overall: n })} label="The trip overall" size={34} />
            <label htmlFor="ovr" className="mt-4 block text-sm font-semibold">
              Anything you&apos;d tell a friend going next? (optional)
            </label>
            <textarea
              id="ovr"
              rows={3}
              value={r.note}
              onChange={(e) => setR({ ...r, note: e.target.value })}
              onBlur={() => update(r)}
              className={`${input} mt-1.5`}
            />
          </fieldset>

          {days.filter((d) => d.stops.length).map((d) => (
            <section key={d.n} className="mt-8">
              <h2 className="text-xl font-bold">
                {d.label}, {shortDate(d.date)}
              </h2>
              <ul className="mt-2 border-t border-line">
                {d.stops.map((s) => (
                  <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-2.5">
                    <span className="min-w-0">
                      <strong className="block">{s.name}</strong>
                      <span className="text-sm text-ink-muted">{s.timeBlock}</span>
                    </span>
                    <span className="flex items-center gap-2">
                      <Stars value={r.stops[s.id] ?? 0} onChange={(n) => update({ ...r, stops: { ...r.stops, [s.id]: n } })} label={`Rate ${s.name}`} size={24} />
                      <span className="w-16 text-sm text-ink-muted">{r.stops[s.id] ? "Rated" : "Not rated"}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {stops.length === 0 && <p className="mt-8 text-ink-muted">This trip had no planned stops to rate.</p>}
        </div>

        <aside className="flex min-w-0 flex-[1_1_320px] flex-col gap-5">
          <form
            className={`${card} space-y-4`}
            onSubmit={async (e) => {
              e.preventDefault();
              update(r);
              if (postIt && user) {
                setPosting(true);
                try {
                  const cloudId = await shareTrip(supabase, user.id, trip.id, "public");
                  const top = stops.filter((s) => (r.stops[s.id] ?? 0) >= 4).slice(0, 3).map((s) => s.name);
                  await createPost(supabase, user.id, {
                    body: r.note.trim() || `My plan for ${city}, rated stop by stop.${top.length ? ` Don't miss ${top.join(", ")}.` : ""}`,
                    tripId: cloudId,
                    destination: trip.destination,
                    placeId: trip.placeId ?? null,
                    tags: ["trip"],
                  });
                  router.push(`/community/trip/${cloudId}`);
                  return;
                } catch {
                  setPosting(false);
                  setPostError("Your ratings are saved, but posting didn't work. Try again.");
                  return;
                }
              }
              router.push("/trips");
            }}
          >
            <h2 className={h2}>
              {rated} of {stops.length} stops rated
            </h2>
            {user ? (
              <label className="flex items-start gap-2.5">
                <input type="checkbox" checked={postIt} onChange={(e) => setPostIt(e.target.checked)} className="mt-1 h-5 w-5 accent-[var(--lagoon)]" />
                <span>
                  Also post this trip to Community as a plan others can copy
                  <span className="block text-sm text-ink-muted">Makes the plan visible to everyone. Your note above becomes the post.</span>
                </span>
              </label>
            ) : configured ? (
              <p className="text-sm text-ink-muted">
                <Link href={`/login?next=${encodeURIComponent(`/trips/${params.trip}/rate`)}`} className="font-semibold text-link">Log in</Link> to post this trip to Community.
              </p>
            ) : null}
            {postError && <p role="alert" className="font-semibold text-danger">{postError}</p>}
            <button type="submit" disabled={posting} className={`${btnPrimary} w-full`}>
              {posting ? "Posting…" : postIt && user ? "Save and post" : "Save ratings"}
            </button>
            <p className="text-sm text-ink-muted">You can change a rating any time.</p>
          </form>
        </aside>
      </main>
      <Footer />
    </div>
  );
}

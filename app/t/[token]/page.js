"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import Avatar from "@/components/Avatar";
import { useAuth } from "@/components/AuthProvider";
import { displayName } from "@/lib/social";
import { tripByShareLink } from "@/lib/shareLinks";
import { copySharedTrip } from "@/lib/copyTrip";
import { useCityPhotoSet } from "@/lib/useCityPhoto";
import { dayPath } from "@/lib/storage";
import { btnPrimary, card, input, label } from "@/lib/ui";

const fmtDay = (d) => new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
const shortDay = (iso) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const isoToday = (n = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};
// fixed_time is minutes after midnight (or "HH:MM").
const clock = (t) => {
  if (t == null || t === "") return null;
  let h, m;
  if (typeof t === "number") [h, m] = [Math.floor(t / 60), t % 60];
  else [h, m] = String(t).split(":").map(Number);
  if (!Number.isFinite(h)) return null;
  return new Date(2000, 0, 1, h, m || 0).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
};
const BLOCK_ORDER = { Morning: 0, Afternoon: 1, Evening: 2, Night: 3 };

// A trip someone shared with a view-only link (/t/<token>): the plan day by
// day, read-only, and a way to copy it into your own trips. Works signed out.
export default function ShareLinkPage() {
  const { token } = useParams();
  const router = useRouter();
  const { configured, supabase } = useAuth();
  const [loaded, setData] = useState(undefined);
  // undefined loading, null missing (or no account service to ask).
  const data = !supabase && configured === false ? null : loaded;
  const [copyDate, setCopyDate] = useState(isoToday(30));

  useEffect(() => {
    if (!supabase) return;
    tripByShareLink(supabase, token)
      .then((d) => setData(d ?? null))
      .catch(() => setData(null));
  }, [supabase, token]);

  const photo = useCityPhotoSet(data?.trip?.place_id ?? null);

  const days = useMemo(() => {
    if (!data) return [];
    const start = new Date(`${data.trip.start_date}T12:00:00`);
    const end = new Date(`${data.trip.end_date}T12:00:00`);
    const list = [];
    for (let d = new Date(start), n = 1; d <= end; d.setDate(d.getDate() + 1), n++) {
      const key = d.toISOString().slice(0, 10);
      const items = data.items
        .filter((i) => i.day === key)
        .sort((a, b) => a.position - b.position || (BLOCK_ORDER[a.time_block] ?? 9) - (BLOCK_ORDER[b.time_block] ?? 9));
      const meta = data.days.find((x) => x.day === key);
      list.push({ key, n, items, start: meta?.start_place ?? null });
    }
    return list;
  }, [data]);

  if (data === undefined) {
    return (
      <div className="flex min-h-screen flex-col bg-paper font-sans text-ink">
        <Navbar />
        <p className="mx-auto w-full max-w-[1280px] px-4 py-16 text-ink-muted sm:px-8">Opening the trip…</p>
      </div>
    );
  }

  if (data === null) {
    return (
      <div className="flex min-h-screen flex-col bg-paper font-sans text-ink">
        <Navbar />
        <main className="mx-auto w-full max-w-[760px] flex-1 px-4 py-16 sm:px-8">
          <h1 className="font-display text-5xl font-extrabold leading-none">This link doesn&apos;t work</h1>
          <p className="mt-4 text-lg text-ink-muted">
            It may have been turned off, or it expired. Ask whoever sent it for a new one.
          </p>
          <Link href="/trips/new" className={`${btnPrimary} mt-6`}>
            Plan your own trip
          </Link>
        </main>
        <Footer />
      </div>
    );
  }

  const { trip, owner, guest } = data;
  const city = trip.destination.split(",")[0];
  const stops = data.items.length;
  const copy = () => {
    const local = copySharedTrip({ trip: { ...trip, id: guest ? null : trip.id }, items: data.items, days: data.days }, copyDate);
    router.push(dayPath(local, 1));
  };

  return (
    <div className="flex min-h-screen flex-col bg-paper font-sans text-ink">
      <Navbar />
      <section className="relative isolate bg-lagoon text-[#F1F4F2]">
        <div aria-hidden="true" className="absolute inset-0 -z-10 overflow-hidden">
          {photo && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photo.src} srcSet={photo.srcSet} sizes="100vw" alt="" className="h-full w-full object-cover" />
          )}
          <div className="absolute inset-0" style={{ background: "linear-gradient(90deg, rgba(8,54,54,.94) 0%, rgba(8,54,54,.7) 55%, rgba(8,54,54,.3) 100%)" }} />
        </div>
        <div className="mx-auto max-w-[1280px] px-4 pb-14 pt-16 min-[1800px]:max-w-[1600px] sm:px-8">
          {guest ? (
            <p className="text-lg">Shared on {shortDay(data.updated_at)}</p>
          ) : (
            <p className="flex items-center gap-3 text-lg">
              <Avatar profile={owner} size={36} />
              <span>
                <strong>{displayName(owner)}</strong> shared their trip
              </span>
            </p>
          )}
          <h1 className="mt-3 font-display text-[clamp(72px,12vw,160px)] font-black uppercase leading-[0.8]">{city}</h1>
          <p className="mt-5 text-xl">
            {fmtDay(trip.start_date)} to {fmtDay(trip.end_date)}. {days.length} day{days.length === 1 ? "" : "s"}, {stops} stop{stops === 1 ? "" : "s"}.
          </p>
          <p className="mt-2 text-[#F1F4F2]/80">
            {guest ? "This is the plan as it was when it was shared." : "This page always shows the latest plan."} View only.
          </p>
        </div>
      </section>

      <main className="mx-auto flex w-full max-w-[1280px] flex-1 flex-wrap items-start gap-10 px-4 pb-20 pt-10 min-[1800px]:max-w-[1600px] sm:px-8">
        <ol className="min-w-0 flex-[999_1_560px] space-y-6">
          {days.map((d) => (
            <li key={d.key} className={card}>
              <h2 className="text-lg font-bold">
                Day {d.n}, {fmtDay(d.key)}
              </h2>
              {d.start && <p className="text-sm text-ink-muted">Starting from {d.start.name ?? "the stay"}</p>}
              {d.items.length ? (
                <ul className="mt-2">
                  {d.items.map((it) => (
                    <li key={it.id ?? `${it.day}:${it.position}`} className="flex flex-wrap items-baseline justify-between gap-3 border-b border-line py-2.5 last:border-0">
                      <span className="min-w-0">
                        <strong className="block">{it.name}</strong>
                        <span className="text-sm text-ink-muted">
                          {[it.category, clock(it.fixed_time) ?? it.time_block].filter(Boolean).join(", ")}
                        </span>
                      </span>
                      {it.place_id && (
                        <a
                          href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(it.name)}&query_place_id=${encodeURIComponent(it.place_id)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-sm font-semibold text-link"
                        >
                          Map
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-ink-muted">Nothing planned yet.</p>
              )}
            </li>
          ))}
        </ol>

        <aside className="flex min-w-0 flex-[1_1_320px] flex-col gap-5">
          <form
            className={`${card} space-y-3`}
            onSubmit={(e) => {
              e.preventDefault();
              copy();
            }}
          >
            <h2 className="text-lg font-bold">Make this trip yours</h2>
            <p className="text-ink-muted">Copy the plan into your trips and change anything. The original stays as it is.</p>
            <label htmlFor="copy-date" className={`${label} block`}>
              Your first day
            </label>
            <input id="copy-date" type="date" min={isoToday()} value={copyDate} onChange={(e) => setCopyDate(e.target.value)} className={input} />
            <button type="submit" className={`${btnPrimary} w-full`}>
              Copy to my trips
            </button>
          </form>
        </aside>
      </main>
      <Footer />
    </div>
  );
}

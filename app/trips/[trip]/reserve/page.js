"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import PageShell from "@/components/PageShell";
import { getDayActivities, saveDayActivities, dayPath } from "@/lib/storage";
import { useTripPage } from "@/lib/useTripPage";
import { dayKey } from "@/lib/utils";
import { formatClock } from "@/lib/openingHours";
import { btnPrimary, card, h2, input, label } from "@/lib/ui";

// 5:00 PM style options every 15 minutes from 7 AM to 11:45 PM.
const TIMES = Array.from({ length: (24 - 7) * 4 }, (_, i) => 7 * 60 + i * 15);

// The design's "Book a table": hands off to where the restaurant takes
// bookings (we don't book anything ourselves), then marks the stop as booked
// with the time you got.
export default function ReservePage() {
  const router = useRouter();
  const data = useTripPage();
  const [q, setQ] = useState(null); // { day, stop }
  const [party, setParty] = useState(2);
  const [form, setForm] = useState({ time: 19 * 60, via: "OpenTable", conf: "" });

  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    setQ({ day: Number(sp.get("day")) || 1, stop: sp.get("stop") });
  }, []);

  if (!data || !q) return null;
  const { trip, days } = data;
  const day = days[q.day - 1];
  const key = day ? dayKey(day.date) : null;
  const plan = key ? getDayActivities(trip, key) : [];
  const place = plan.find((p) => p.id === q.stop);
  const city = trip.destination.split(",")[0];
  const back = dayPath(trip, q.day);

  if (!place) {
    return (
      <PageShell width="max-w-[760px]">
        <h1 className="font-display text-5xl font-extrabold">That stop isn&apos;t in the plan</h1>
        <p className="mt-3 text-ink-muted">It may have been moved or removed.</p>
        <Link href={back} className={`${btnPrimary} mt-5`}>
          Back to Day {q.day}
        </Link>
      </PageShell>
    );
  }

  const dateLabel = day.date.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" });
  const search = encodeURIComponent(`${place.name} ${city}`);
  const options = [
    place.website && ["The restaurant's website", "Their own booking page", place.website, "Open their website"],
    ["OpenTable", "Pick a time and confirm there", `https://www.opentable.com/s?term=${search}&covers=${party}`, "Search OpenTable"],
    ["Resy", "Search Resy for this restaurant", `https://www.google.com/search?q=${encodeURIComponent(`${place.name} ${city} site:resy.com`)}`, "Find it on Resy"],
    place.phoneIntl && ["Call them", place.phoneIntl, `tel:${place.phoneIntl.replace(/\s+/g, "")}`, "Call"],
  ].filter(Boolean);

  const markBooked = (e) => {
    e.preventDefault();
    const note = [place.note, form.conf && `Confirmation ${form.conf} (${form.via})`].filter(Boolean).join("\n") || null;
    saveDayActivities(
      trip,
      key,
      plan.map((p) => (p.id === place.id ? { ...p, booked: true, fixedTime: form.time, bookedVia: form.via, note } : p)),
    );
    router.push(back);
  };

  return (
    <PageShell>
      <Link href={back} className="font-semibold text-link">
        Back to Day {q.day} in {city}
      </Link>
      <div className="mt-6 flex flex-wrap items-start gap-10">
        <div className="min-w-0 flex-[999_1_520px] space-y-8">
          <section className="rounded-md bg-ink-surface p-5 sm:p-7 text-[#F1F4F2]">
            <p className="text-[#C7D2DD]">Book a table</p>
            <h1 className="mt-1 font-display text-[clamp(44px,6vw,64px)] font-extrabold leading-none">{place.name}</h1>
            <p className="mt-3 text-[#C7D2DD]">{place.address}</p>
            <div className="mt-5 flex flex-wrap items-end gap-6">
              <p>
                <span className="block text-sm text-[#C7D2DD]">Date</span>
                <strong className="text-lg">{dateLabel}</strong>
              </p>
              <div>
                <span className="block text-sm text-[#C7D2DD]" id="party-l">Party size</span>
                <div className="mt-1 flex items-center gap-3" role="group" aria-labelledby="party-l">
                  <button type="button" aria-label="Fewer people" onClick={() => setParty((n) => Math.max(1, n - 1))} className="h-11 w-11 rounded-full border border-[#3A4D6B] text-xl">
                    −
                  </button>
                  <strong className="min-w-[5ch] text-center text-lg">
                    {party} {party === 1 ? "person" : "people"}
                  </strong>
                  <button type="button" aria-label="More people" onClick={() => setParty((n) => Math.min(20, n + 1))} className="h-11 w-11 rounded-full border border-[#3A4D6B] text-xl">
                    +
                  </button>
                </div>
              </div>
            </div>
          </section>

          <section>
            <h2 className="font-display text-[clamp(32px,4.5vw,40px)] font-extrabold leading-tight">Choose where to book</h2>
            <p className="text-ink-muted">
              Opens in a new tab. OpenTable gets your party size; pick the time
              and confirm there. Not every restaurant is on every service.
            </p>
            <ul className="mt-4 border-t border-line">
              {options.map(([name, sub, href, cta]) => (
                <li key={name} className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-4">
                  <span>
                    <strong className="block">{name}</strong>
                    <span className="text-ink-muted">{sub}</span>
                  </span>
                  <a href={href} target={href.startsWith("tel:") ? undefined : "_blank"} rel="noopener noreferrer" className={btnPrimary}>
                    {cta}
                  </a>
                </li>
              ))}
            </ul>
          </section>
        </div>

        <aside className="flex min-w-0 flex-[1_1_320px] flex-col gap-5">
          <form className={`${card} space-y-3.5`} onSubmit={markBooked}>
            <h2 className={h2}>Booked it? Add it to your plan</h2>
            <p className="text-ink-muted">So Day {q.day} shows this stop as booked, at the time you got.</p>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="btime" className={label}>Time you booked</label>
              <select id="btime" value={form.time} onChange={(e) => setForm({ ...form, time: Number(e.target.value) })} className={input}>
                {TIMES.map((m) => (
                  <option key={m} value={m}>{formatClock(m)}</option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="bvia" className={label}>Booked through</label>
              <select id="bvia" value={form.via} onChange={(e) => setForm({ ...form, via: e.target.value })} className={input}>
                {["OpenTable", "Resy", "Restaurant website", "Phone", "Other"].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="bconf" className={label}>Confirmation number (optional)</label>
              <input id="bconf" value={form.conf} onChange={(e) => setForm({ ...form, conf: e.target.value })} className={input} />
            </div>
            <button type="submit" className={`${btnPrimary} w-full`}>
              Mark as booked
            </button>
          </form>
        </aside>
      </div>
    </PageShell>
  );
}

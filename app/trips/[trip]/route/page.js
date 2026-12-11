"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import TripShell from "@/components/TripShell";
import { PlaceholderTag } from "@/components/Placeholder";
import { getDayStart, dayPath } from "@/lib/storage";
import { tripDateRange, countWord } from "@/lib/useTripPage";
import { tripDays, shortDate } from "@/lib/tripPlan";
import { btnPrimary, card, h1, h2, input, label } from "@/lib/ui";

// The design's "Route": the cities on the trip in order. Trips have one city
// for now, so adding cities and travel between them is a placeholder.
function Route({ trip }) {
  const days = useMemo(() => tripDays(trip), [trip]);
  const city = trip.destination.split(",")[0];
  const stay = getDayStart(trip, days[0]?.key);
  const planned = days.filter((d) => d.stops.length).length;

  return (
    <div className="flex flex-wrap items-start gap-12">
      <section className="min-w-0 flex-[999_1_560px]">
        <h1 className={h1}>Route</h1>
        <p className="mt-3 max-w-[60ch] leading-relaxed text-ink-muted">
          Each city gets its own days, weather, essentials and tips. Travel
          between cities gets its own row.
        </p>

        <ol className="mt-6">
          <li className="flex flex-wrap items-center gap-5 rounded-md border border-line bg-surface p-[22px]">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-ink-surface font-display text-2xl font-black text-[#F1F4F2]">1</span>
            <div className="min-w-0 flex-1">
              <p className="text-sm text-ink-muted">{tripDateRange(days)}</p>
              <p className="font-display text-[clamp(36px,5.5vw,48px)] font-black uppercase leading-[0.9]">{city}</p>
              <p className="mt-1 text-ink-muted">
                {countWord(days.length).replace(/^./, (c) => c.toUpperCase())} day{days.length === 1 ? "" : "s"}, {planned} planned.{" "}
                {stay ? `Starting from ${stay.name}.` : "No place to stay added yet."}
              </p>
            </div>
            <Link href={dayPath(trip, 1)} className={btnPrimary}>
              Open {city} days
            </Link>
          </li>
        </ol>

        <h2 className={`${h2} mt-8`}>Day by day</h2>
        <ul className="mt-2 border-t border-line">
          {days.map((d) => (
            <li key={d.n} className="flex flex-wrap items-baseline justify-between gap-3 border-b border-line py-3">
              <Link href={dayPath(trip, d.n)} className="font-semibold text-link">
                {d.label}, {shortDate(d.date)}
              </Link>
              <span className="text-ink-muted">
                {d.stops.length
                  ? `${d.stops.length} stop${d.stops.length === 1 ? "" : "s"}: ${d.stops.slice(0, 3).map((s) => s.name).join(", ")}${d.stops.length > 3 ? ", and more" : ""}`
                  : "Nothing planned yet"}
              </span>
            </li>
          ))}
        </ul>
      </section>

      {/* PLACEHOLDER: multi-city trips aren't built yet. */}
      <aside className="flex min-w-0 flex-[1_1_320px] flex-col gap-5">
        <form className={`${card} border-dashed`} onSubmit={(e) => e.preventDefault()}>
          <PlaceholderTag className="mb-3" />
          <h2 className={h2}>Add a city</h2>
          <div className="mt-3 flex flex-col gap-1.5">
            <label htmlFor="cityq" className={label}>City</label>
            <input id="cityq" disabled placeholder="Coming later" className={`${input} opacity-60`} />
          </div>
          <p className="mt-3 text-sm text-ink-muted">
            Easy to add from {city}: [NEARBY CITIES AND HOW TO GET THERE]
          </p>
        </form>
        <div className={card}>
          <h2 className={h2}>What changes in each city</h2>
          <p className="mt-2 leading-relaxed text-ink-muted">
            Weather, essentials, tips and recommendations will follow the city
            you&apos;re in on each day.
          </p>
        </div>
      </aside>
    </div>
  );
}

export default function RoutePage() {
  return (
    <TripShell section="route" subtitle={({ days }) => `${tripDateRange(days)}.`}>
      {({ trip }) => <Route trip={trip} />}
    </TripShell>
  );
}

"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import TripShell from "@/components/TripShell";
import { cachedJson, readApi, TTL } from "@/lib/apiCache";
import { getCities, saveCities, cityForDay, legs, clash } from "@/lib/tripCities";
import { canEdit } from "@/lib/tripSharing";
import { getDayStart, dayPath } from "@/lib/storage";
import { tripDateRange, countWord } from "@/lib/useTripPage";
import { tripDays, shortDate } from "@/lib/tripPlan";
import { btnPrimary, card, h1, h2, input, label } from "@/lib/ui";

// Straight-line distance in km between two { lat, lng }.
function kmBetween(a, b) {
  const rad = (d) => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

// City search (Google Places, cities only).
function CitySearch({ onPick }) {
  const [q, setQ] = useState("");
  const [options, setOptions] = useState([]);
  const timer = useRef(null);
  return (
    <div className="relative flex flex-col gap-1.5">
      <label htmlFor="cityq" className={label}>City</label>
      <input
        id="cityq"
        value={q}
        autoComplete="off"
        placeholder="e.g. Porto"
        onChange={(e) => {
          const v = e.target.value;
          setQ(v);
          onPick(null);
          clearTimeout(timer.current);
          if (v.trim().length < 2) return setOptions([]);
          timer.current = setTimeout(async () => {
            try {
              const d = await readApi(await fetch(`/api/places?input=${encodeURIComponent(v)}`));
              setOptions(d.predictions ?? []);
            } catch {
              setOptions([]);
            }
          }, 300);
        }}
        onBlur={() => setTimeout(() => setOptions([]), 150)}
        className={input}
      />
      {options.length > 0 && (
        <ul className="absolute left-0 right-0 top-full z-30 mt-1 overflow-hidden rounded-md border border-line bg-surface shadow-pop">
          {options.map((o) => (
            <li key={o.place_id}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setQ(o.description);
                  setOptions([]);
                  onPick({ name: o.description, placeId: o.place_id });
                }}
                className="w-full border-b border-line px-4 py-3 text-left last:border-0 hover:bg-paper"
              >
                <span className="block font-semibold">{o.structured_formatting?.main_text ?? o.description}</span>
                <span className="block text-sm text-ink-muted">{o.structured_formatting?.secondary_text}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// The design's "Route": the cities on the trip in order, with travel between
// them. The trip's destination covers every day not given to another city.
function Route({ trip }) {
  const days = useMemo(() => tripDays(trip), [trip]);
  const [version, setVersion] = useState(0);
  const stays = useMemo(() => legs(trip, days.length), [trip, days.length, version]); // eslint-disable-line react-hooks/exhaustive-deps
  const [coords, setCoords] = useState({});
  const [pick, setPick] = useState(null);
  const [range, setRange] = useState({ from: Math.min(2, days.length), to: days.length });
  const [error, setError] = useState(null);
  const editable = canEdit(trip);

  const ids = [...new Set(stays.map((s) => s.placeId).filter(Boolean))].join(",");
  useEffect(() => {
    if (!ids) return;
    cachedJson(`/api/place-locations?ids=${ids.split(",").map(encodeURIComponent).join(",")}`, { ttl: TTL.day })
      .then((d) => setCoords(d.locations ?? {}))
      .catch(() => {});
  }, [ids]);

  const add = (e) => {
    e.preventDefault();
    if (!pick) return setError("Pick a city from the list.");
    const from = Number(range.from);
    const to = Number(range.to);
    const problem = clash(trip, from, to);
    if (problem) return setError(problem);
    saveCities(trip, [...getCities(trip), { id: `c:${Date.now()}`, name: pick.name, placeId: pick.placeId, from, to }]);
    setPick(null);
    setError(null);
    setVersion((v) => v + 1);
  };
  const remove = (id) => {
    saveCities(trip, getCities(trip).filter((c) => c.id !== id));
    setVersion((v) => v + 1);
  };

  return (
    <div className="flex flex-wrap items-start gap-12">
      <section className="min-w-0 flex-[999_1_560px]">
        <h1 className={h1}>Route</h1>
        <p className="mt-3 max-w-[60ch] leading-relaxed text-ink-muted">
          Each city gets its own days, with ideas and weather for that city. Travel between cities gets its own row.
        </p>

        <ol className="mt-6 space-y-3">
          {stays.map((st, i) => {
            const stDays = days.slice(st.from - 1, st.to);
            const planned = stDays.filter((d) => d.stops.length).length;
            const stay = getDayStart(trip, stDays[0]?.key);
            const next = stays[i + 1];
            const a = coords[st.placeId];
            const b = next && coords[next.placeId];
            const dist = a && b ? kmBetween(a, b) : null;
            const name = st.name.split(",")[0];
            return (
              <li key={`${st.id}:${st.from}`}>
                <div className="flex flex-wrap items-center gap-5 rounded-md border border-line bg-surface p-[22px]">
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-ink-surface font-display text-2xl font-black text-[#F1F4F2]">{i + 1}</span>
                  {/* Wide enough to read: on phones the buttons go below. */}
                  <div className="min-w-0 flex-[1_1_min(240px,calc(100%-68px))]">
                    <p className="text-sm text-ink-muted">
                      {st.from === st.to ? `Day ${st.from}` : `Days ${st.from} to ${st.to}`}, {shortDate(stDays[0].date)}
                      {stDays.length > 1 ? ` to ${shortDate(stDays[stDays.length - 1].date)}` : ""}
                    </p>
                    <p className="font-display text-[clamp(36px,5.5vw,48px)] font-black uppercase leading-[0.9]">{name}</p>
                    <p className="mt-1 text-ink-muted">
                      {countWord(stDays.length).replace(/^./, (c) => c.toUpperCase())} day{stDays.length === 1 ? "" : "s"}, {planned} planned.{" "}
                      {stay ? `Starting from ${stay.name}.` : "No place to stay added yet."}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <Link href={dayPath(trip, st.from)} className={btnPrimary}>
                      Open {name} days
                    </Link>
                    {!st.main && editable && (
                      <button type="button" onClick={() => remove(st.id)} className="font-semibold text-danger underline">
                        Remove
                      </button>
                    )}
                  </div>
                </div>
                {next && (
                  <div className="ml-6 flex flex-wrap items-center gap-x-4 gap-y-1 border-l-2 border-dashed border-field-border py-3 pl-8 text-ink-muted">
                    <span>
                      {name} to {next.name.split(",")[0]} on Day {next.from}
                      {dist ? `, about ${Math.round(dist).toLocaleString("en-US")} km in a straight line` : ""}
                    </span>
                    {a && b && (
                      <a
                        href={`https://www.google.com/maps/dir/?api=1&origin=${a.lat},${a.lng}&destination=${b.lat},${b.lng}&travelmode=transit`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-link"
                      >
                        Trains and buses
                      </a>
                    )}
                    {(!dist || dist > 300) && (
                      <Link href="/flights" className="font-semibold text-link">
                        Flights
                      </Link>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ol>

        <h2 className={`${h2} mt-8`}>Day by day</h2>
        <ul className="mt-2 border-t border-line">
          {days.map((d) => (
            <li key={d.n} className="flex flex-wrap items-baseline justify-between gap-3 border-b border-line py-3">
              <Link href={dayPath(trip, d.n)} className="font-semibold text-link">
                {d.label}, {shortDate(d.date)}, {cityForDay(trip, d.n).name.split(",")[0]}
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

      <aside className="flex min-w-0 flex-[1_1_320px] flex-col gap-5">
        {editable && days.length > 1 && (
          <form className={`${card} space-y-3`} onSubmit={add}>
            <h2 className={h2}>Add a city</h2>
            <CitySearch onPick={setPick} />
            <div className="flex gap-3">
              {[
                ["from", "First day"],
                ["to", "Last day"],
              ].map(([k, l]) => (
                <label key={k} className="flex flex-1 flex-col gap-1.5 text-sm font-semibold">
                  {l}
                  <select value={range[k]} onChange={(e) => setRange({ ...range, [k]: Number(e.target.value) })} className={`${input} font-normal`}>
                    {days.map((d) => (
                      <option key={d.n} value={d.n}>
                        Day {d.n}, {shortDate(d.date)}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
            {error && (
              <p role="alert" className="font-semibold text-danger">
                {error}
              </p>
            )}
            <button type="submit" className={`${btnPrimary} w-full`}>
              Add city
            </button>
            <p className="text-sm text-ink-muted">Days you give another city keep their plans; ideas and weather switch to that city.</p>
          </form>
        )}
        <div className={card}>
          <h2 className={h2}>What changes in each city</h2>
          <p className="mt-2 leading-relaxed text-ink-muted">
            Each day&apos;s ideas and weather follow the city you&apos;re in that day. Essentials and tips are for the trip&apos;s main city.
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

"use client";

import { useStored } from "@/lib/useClient";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import TripShell from "@/components/TripShell";
import WeatherIcon from "@/components/WeatherIcon";
import { countryFor } from "@/lib/countries";
import { getTripData, saveTripData, getDayStart, dayPath } from "@/lib/storage";
import { daysUntil } from "@/lib/useTripPage";
import { tripDays } from "@/lib/tripPlan";
import { formatClock } from "@/lib/openingHours";
import { formatTemp, useTempUnit } from "@/lib/units";
import { useDayWeather } from "@/lib/useDayWeather";
import { btnOutline, btnPrimary, card, h2, bookedChip, toBookChip } from "@/lib/ui";

const DELAYS = [0, 15, 30, 60];

// Which day "today" is: the current day during the trip, otherwise Day 1 as
// a preview (or the last day once the trip is over).
function pickDay(trip, days) {
  const until = daysUntil(trip);
  if (until > 0) return { index: 0, mode: "before", until };
  const i = -until;
  if (i < days.length) return { index: i, mode: "during" };
  return { index: days.length - 1, mode: "after" };
}

// The design's "Today": what's next, running late, the rest of the day, and
// today's essentials. Done and skipped stops are saved per day.
function Today({ trip }) {
  const [unit] = useTempUnit();
  const days = useMemo(() => tripDays(trip), [trip]);
  const pick = pickDay(trip, days);
  const day = days[pick.index];
  const weather = useDayWeather(trip, day?.date);
  const [state, setState] = useStored(() => (day ? getTripData(trip, `today:${day.key}`, { done: [], skipped: [] }) : { done: [], skipped: [] }), [trip, day], { done: [], skipped: [] });
  const [delay, setDelay] = useState(0);
  const [now, setNow] = useState(() => new Date());
  const country = countryFor(trip.destination);
  const start = day ? getDayStart(trip, day.key) : null;

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(t);
  }, [trip, day]);

  if (!day) return null;
  const save = (next) => {
    setState(next);
    saveTripData(trip, `today:${day.key}`, next);
  };
  const handled = (id) => state.done.includes(id) || state.skipped.includes(id);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const shifted = (id) => (day.times[id] ? day.times[id].arrive + delay : null);
  const next = day.stops.find((s) => !handled(s.id) && (pick.mode !== "during" || (day.times[s.id]?.leave ?? 0) + delay > nowMin)) ?? day.stops.find((s) => !handled(s.id));
  const bookable = day.stops.filter((s) => s.reservable || s.booked !== undefined);
  const block = nowMin < 12 * 60 ? "Morning" : nowMin < 17 * 60 ? "Afternoon" : "Evening";
  const nowWeather = weather?.blocks?.[pick.mode === "during" ? block : "Afternoon"] ?? weather;

  return (
    <div className="flex flex-wrap items-start gap-10">
      <div className="min-w-0 flex-[999_1_560px] space-y-8">
        {pick.mode !== "during" && (
          <p role="note" className="rounded-md bg-lagoon-tint px-4 py-3.5 text-lagoon-deep">
            {pick.mode === "before"
              ? `Your trip starts in ${pick.until} day${pick.until === 1 ? "" : "s"}. This is how Day 1 will look on the day.`
              : "This trip is over. Here's how the last day went."}
          </p>
        )}

        {day.stops.length === 0 ? (
          <div className="rounded-md border-2 border-dashed border-field-border px-7 py-8">
            <p className="font-display text-[clamp(32px,4.5vw,40px)] font-extrabold leading-none">Nothing planned for {day.label}</p>
            <p className="mt-2.5 text-ink-muted">Add stops to the plan and they&apos;ll show here, in order, on the day.</p>
            <Link href={dayPath(trip, day.n)} className={`${btnPrimary} mt-5`}>
              Plan {day.label}
            </Link>
          </div>
        ) : next ? (
          <section className="rounded-md bg-ink-surface p-5 sm:p-7 text-[#F1F4F2]">
            <p className="text-[#C7D2DD]">
              Next up{shifted(next.id) != null ? <> at <strong className="text-[#F1F4F2]">{formatClock(shifted(next.id))}</strong></> : null}
              {delay ? `, ${delay} minutes later than planned` : ""}.
            </p>
            <h1 className="mt-2 font-display text-[clamp(40px,5vw,56px)] font-extrabold leading-none">{next.name}</h1>
            <p className="mt-3 text-[#C7D2DD]">
              {next.address}
              {next.reservable && !next.booked ? ". Takes reservations, not booked yet." : ""}
            </p>
            <div className="mt-5 flex flex-wrap gap-2.5">
              {next.mapsUrl && (
                <a href={next.mapsUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center rounded-full bg-marigold px-5 font-bold text-[#132238] no-underline">
                  Get directions
                </a>
              )}
              <button type="button" onClick={() => save({ ...state, done: [...state.done, next.id] })} className="min-h-11 rounded-full bg-[#F1F4F2] px-5 font-bold text-[#132238]">
                Mark as done
              </button>
              <button type="button" onClick={() => save({ ...state, skipped: [...state.skipped, next.id] })} className="min-h-11 rounded-full border border-[#3A4D6B] px-5 font-semibold text-[#F1F4F2]">
                Skip this stop
              </button>
            </div>
          </section>
        ) : (
          <section className={card}>
            <h1 className="font-display text-[clamp(32px,4.5vw,40px)] font-extrabold leading-tight">That&apos;s everything for {day.label}</h1>
            <button type="button" onClick={() => save({ done: [], skipped: [] })} className={`${btnOutline} mt-3`}>
              Start the day over
            </button>
          </section>
        )}

        {day.stops.length > 0 && (
          <section>
            <h2 className={h2}>Running late?</h2>
            <div className="mt-3 flex flex-wrap gap-2">
              {DELAYS.map((d) => (
                <button
                  key={d}
                  type="button"
                  aria-pressed={delay === d}
                  onClick={() => setDelay(d)}
                  className={`min-h-11 rounded-full border px-4 font-semibold ${delay === d ? "border-ink-surface bg-ink-surface text-[#F1F4F2]" : "border-line bg-surface"}`}
                >
                  {d ? `${d} minutes` : "On time"}
                </button>
              ))}
            </div>
            <p role="status" className="mt-2 text-sm text-ink-muted">
              {delay ? `The times below are pushed back ${delay} minutes. Check stops with a set time or a booking.` : "Times are from your plan, without travel between stops."}
            </p>
          </section>
        )}

        {day.stops.length > 0 && (
          <section>
            <h2 className={h2}>The rest of {pick.mode === "during" ? "today" : day.label}</h2>
            <ol className="mt-3 border-t border-line">
              {day.stops.map((s) => {
                const done = state.done.includes(s.id);
                const skipped = state.skipped.includes(s.id);
                return (
                  <li key={s.id} className="grid grid-cols-[80px_minmax(0,1fr)_auto] items-center gap-3.5 border-b border-line py-3.5">
                    <span className="font-bold">{shifted(s.id) != null ? formatClock(shifted(s.id)) : ""}</span>
                    <span className={done || skipped ? "text-ink-muted line-through" : "font-semibold"}>{s.name}</span>
                    <span className="flex items-center gap-3 text-sm">
                      {done ? (
                        <span className={bookedChip}>Done</span>
                      ) : skipped ? (
                        <span className="text-ink-muted">Skipped</span>
                      ) : s === next ? (
                        <span className="font-bold text-link">Next</span>
                      ) : null}
                      {(done || skipped) && (
                        <button
                          type="button"
                          onClick={() => save({ done: state.done.filter((x) => x !== s.id), skipped: state.skipped.filter((x) => x !== s.id) })}
                          className="font-semibold text-link underline"
                        >
                          Undo
                        </button>
                      )}
                    </span>
                  </li>
                );
              })}
            </ol>
          </section>
        )}
      </div>

      <aside aria-label="Today's essentials" className="flex min-w-0 flex-[1_1_320px] flex-col gap-5">
        <div className={`${card} flex items-center gap-4`}>
          {weather === undefined ? (
            <p className="text-ink-muted">Loading the weather…</p>
          ) : nowWeather ? (
            <>
              <WeatherIcon condition={nowWeather.condition} size={44} />
              <div>
                <p className="font-display text-[clamp(34px,5vw,44px)] font-extrabold leading-none">{formatTemp(nowWeather.temp ?? weather.max, unit, true)}</p>
                <p className="mt-1">
                  {nowWeather.condition}
                  {pick.mode === "during" ? " now" : ""}
                </p>
                {weather.kind === "typical" && <p className="text-sm text-ink-muted">Typical for this date.</p>}
              </div>
            </>
          ) : (
            <p className="text-ink-muted">The weather isn&apos;t available right now.</p>
          )}
        </div>

        <div className={card}>
          <h2 className={h2}>Tickets and bookings</h2>
          {bookable.length ? (
            <ul className="mt-2">
              {bookable.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-3 border-b border-line py-3 last:border-0">
                  <span className="min-w-0">
                    <strong className="block truncate">{s.name}</strong>
                    <span className="text-sm text-ink-muted">{shifted(s.id) != null ? formatClock(shifted(s.id)) : ""}</span>
                  </span>
                  <span className={s.booked ? bookedChip : toBookChip}>{s.booked ? "Booked" : "To book"}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-ink-muted">No bookings for this day.</p>
          )}
        </div>

        <div className={card}>
          <h2 className={h2}>If you need help</h2>
          <dl className="mt-2 space-y-2">
            {country && (
              <div>
                <dt className="inline font-semibold">Emergency: </dt>
                <dd className="inline font-display text-2xl font-extrabold">{country.emergency}</dd>
              </div>
            )}
            <div>
              <dt className="inline font-semibold">Where you&apos;re staying: </dt>
              <dd className="inline">{start ? start.name : <Link href={dayPath(trip, day.n)} className="text-link underline">Add a starting point</Link>}</dd>
            </div>
          </dl>
        </div>
      </aside>
    </div>
  );
}

export default function TodayPage() {
  return (
    <TripShell
      section="today"
      subtitle={({ trip, days }) => {
        const p = pickDay(trip, days);
        const d = days[p.index]?.date;
        return d ? `${d.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}. Day ${p.index + 1} of ${days.length}.` : "";
      }}
    >
      {({ trip }) => <Today trip={trip} />}
    </TripShell>
  );
}

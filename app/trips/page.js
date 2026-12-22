"use client";

import dynamic from "next/dynamic";
import { canEdit, roleOf, isSharedTripId, ROLE_LABELS } from "@/lib/tripSharing";
import { cachedJson, TTL } from "@/lib/apiCache";
import { useAuth } from "@/components/AuthProvider";
import { SYNC_EVENT } from "@/components/CloudSync";
import { LoadingTrips } from "@/components/States";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { getDaysArray, getCityName, getDaysUntil, dayKey } from "@/lib/utils";
import { countryFor } from "@/lib/countries";
import { openTimesOfDay } from "@/lib/openingHours";
import { formatTemp, useTempUnit } from "@/lib/units";
import {
  getActiveTrip,
  getTrips,
  setActiveTrip,
  deleteTrip,
  dayPath,
  tripPath,
  getDayActivities,
  getDayStart,
} from "@/lib/storage";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import DayCard from "@/components/DayCard";
import HomeTripCard from "@/components/HomeTripCard";
import WeatherIcon from "@/components/WeatherIcon";
import GoodToKnow from "@/components/GoodToKnow";
import CurrencyCard from "@/components/CurrencyCard";

const EditTripModal = dynamic(() => import("@/components/EditTripModal"));

const isPast = (t) => getDaysUntil(t.endDate) < 0;

// Upcoming trips first (soonest first), then past trips (most recent first).
function sortTrips(trips) {
  const upcoming = trips
    .filter((t) => !isPast(t))
    .sort((a, b) => new Date(a.startDate) - new Date(b.startDate));
  const past = trips
    .filter(isPast)
    .sort((a, b) => new Date(b.startDate) - new Date(a.startDate));
  return [...upcoming, ...past];
}

export default function HomePage() {
  const router = useRouter();
  const [trips, setTrips] = useState([]);
  const [trip, setTrip] = useState(null);
  const [days, setDays] = useState([]);
  const [currency, setCurrency] = useState(null); // { from, to, rate } from the converter
  const [weather, setWeather] = useState(null); // weather right now
  const [tripWeather, setTripWeather] = useState(undefined); // { timezone, days } | null
  const [cardWeather, setCardWeather] = useState({}); // trip id -> first day's weather
  const [plans, setPlans] = useState([]); // planned places per day
  const [showAllWeather, setShowAllWeather] = useState(false);
  const [editing, setEditing] = useState(null); // trip being edited
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [unit] = useTempUnit();
  const rowRef = useRef(null);
  // Incremented on every trip switch so late responses for an old trip are ignored.
  const loadId = useRef(0);
  const shownId = useRef(null);

  // Loads the details, currency and weather for the given trip.
  const showTrip = (t) => {
    shownId.current = t.id;
    const id = ++loadId.current;
    const current = () => id === loadId.current;
    setTrip(t);
    setConfirmDelete(false);
    setShowAllWeather(false);
    const tripDays = getDaysArray(t.startDate, t.endDate);
    setDays(tripDays);
    setPlans(
      tripDays.map((d) =>
        getDayActivities(t, dayKey(d.date)).filter((p) => p && typeof p === "object"),
      ),
    );

    setTripWeather(undefined);
    const twParams = new URLSearchParams({
      start: dayKey(tripDays[0].date),
      end: dayKey(tripDays[tripDays.length - 1].date),
    });
    if (t.placeId) twParams.set("placeId", t.placeId);
    cachedJson(`/api/trip-weather?${twParams}`, { ttl: TTL.long })
      .then((d) => current() && setTripWeather(d.error ? null : d))
      .catch(() => current() && setTripWeather(null));

    setCurrency(null);

    const weatherParams = new URLSearchParams({ city: getCityName(t.destination) });
    if (t.placeId) weatherParams.set("placeId", t.placeId);
    setWeather(null);
    cachedJson(`/api/weather?${weatherParams}`, { ttl: TTL.short })
      .then((d) => {
        if (current() && d.temp !== undefined) setWeather(d);
      })
      .catch(() => {});
  };

  // Weather on each trip card: the first day of the trip.
  const loadCardWeather = (list) => {
    list
      .filter((t) => !isPast(t))
      .forEach((t) => {
        const first = dayKey(new Date(t.startDate));
        const params = new URLSearchParams({ start: first, end: first });
        if (t.placeId) params.set("placeId", t.placeId);
        cachedJson(`/api/trip-weather?${params}`, { ttl: TTL.long })
          .then((d) => {
            const w = d.days?.[0];
            if (w) setCardWeather((c) => ({ ...c, [t.id]: w }));
          })
          .catch(() => {});
      });
  };

  const { configured, loading: authLoading, user } = useAuth();
  const [waitingForAccount, setWaitingForAccount] = useState(false);

  // Get each trip's day page ready in the background once this page is idle,
  // so opening a trip is quick.
  useEffect(() => {
    if (!trips.length) return;
    const idle = window.requestIdleCallback ?? ((fn) => setTimeout(fn, 1000));
    const cancel = window.cancelIdleCallback ?? clearTimeout;
    const h = idle(() => trips.slice(0, 8).forEach((t) => router.prefetch(dayPath(t, 1))));
    return () => cancel(h);
  }, [trips, router]);

  // Shows the trips in this browser. With none here and someone signed in,
  // waits for their trips to come down from the account before sending them
  // to add a trip.
  useEffect(() => {
    const load = (finalTry) => {
      const t = getActiveTrip();
      if (!t) {
        if (!finalTry && configured && (authLoading || user)) {
          setWaitingForAccount(true);
          return;
        }
        router.replace("/trips/new");
        return;
      }
      setWaitingForAccount(false);
      const all = sortTrips(getTrips());
      setTrips(all);
      const keep = all.find((x) => x.id === shownId.current);
      showTrip(keep ?? t);
      loadCardWeather(all);
    };
    load(false);
    // Trips added or changed on another device arrive with each sync.
    const onSync = (e) => {
      if (e.detail.state === "synced" && (e.detail.added || e.detail.refreshed || !getTrips().length)) load(true);
      if (e.detail.state === "error" && !getTrips().length) load(true);
    };
    window.addEventListener(SYNC_EVENT, onSync);
    return () => window.removeEventListener(SYNC_EVENT, onSync);
  }, [router, configured, authLoading, user]);

  const selectTrip = (t) => {
    if (t.id === trip?.id) return;
    setActiveTrip(t.id);
    showTrip(t);
  };

  const openPlan = (t) => {
    setActiveTrip(t.id);
    router.push(dayPath(t, 1));
  };

  const handleDeleteTrip = () => {
    deleteTrip(trip.id);
    const next = getActiveTrip();
    if (!next) {
      router.replace("/trips/new");
      return;
    }
    setTrips(sortTrips(getTrips()));
    showTrip(next);
  };

  const scrollRow = (dir) =>
    rowRef.current?.scrollBy({ left: dir * 340, behavior: "smooth" });

  // The arrows have a fixed place (next to the title on phones), so nothing
  // moves when the loading text is replaced by a longer line.
  const heading = (text) => (
    <section aria-labelledby="trips-h" className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2.5">
      <h1 id="trips-h" className="font-display text-[clamp(44px,6vw,64px)] font-extrabold leading-none">
        Your trips
      </h1>
      <p role="status" className="col-span-2 row-start-2 text-[17px] text-ink-muted sm:col-span-1">{text}</p>
      <div className="col-start-2 row-start-1 flex items-center gap-2.5 sm:row-span-2 sm:self-end">
        <button
          type="button"
          onClick={() => scrollRow(-1)}
          aria-label="Scroll trips back"
          className="flex h-12 w-12 items-center justify-center rounded-full border border-line-strong text-ink-muted hover:border-ink hover:text-ink"
        >
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M15 6l-6 6 6 6" /></svg>
        </button>
        <button
          type="button"
          onClick={() => scrollRow(1)}
          aria-label="Scroll trips forward"
          className="flex h-12 w-12 items-center justify-center rounded-full bg-ink-surface text-[#F1F4F2] hover:opacity-90"
        >
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M9 6l6 6-6 6" /></svg>
        </button>
      </div>
    </section>
  );

  // Rendered on the server too, so the page shows right away and the trips
  // fill in once the browser has read them. A screen tall, so the footer
  // starts out of view instead of jumping there.
  if (!trip) {
    return (
      <div className="flex min-h-screen flex-col bg-paper font-sans text-ink">
        <Navbar />
        <main className="mx-auto w-full max-w-[1280px] min-[1800px]:max-w-[1600px] min-h-screen px-4 sm:px-8 pb-20 pt-12">
          {heading(waitingForAccount ? "Getting your trips from your account…" : "Loading your trips…")}
          <LoadingTrips />
        </main>
        <Footer />
      </div>
    );
  }

  const cityName = getCityName(trip.destination);
  const upcoming = trips.filter((t) => !isPast(t));
  const tripPast = isPast(trip);
  const tripNow = !tripPast && getDaysUntil(trip.startDate) <= 0;
  const stops = plans.reduce((n, p) => n + p.length, 0);
  const emptyDays = plans.filter((p) => p.length === 0).length;
  const stayingAt =
    days.map((d) => getDayStart(trip, dayKey(d.date))?.name).find(Boolean) ?? null;

  const weatherDays = tripWeather?.days ?? [];
  const shownWeather = showAllWeather ? weatherDays : weatherDays.slice(0, 7);

  const nextUp = upcoming[0];
  const subtitle = upcoming.length
    ? `${upcoming.length} trip${upcoming.length === 1 ? "" : "s"} coming up. Next up: ${getCityName(nextUp.destination)} in ${new Date(nextUp.startDate).toLocaleDateString("en-US", { month: "long" })}.`
    : "No trips coming up. Add one to start planning.";

  const sectionTitle = tripPast
    ? `Your ${cityName} trip`
    : tripNow
      ? `You're in ${cityName}`
      : `Getting ready for ${cityName}`;

  return (
    <div className="flex min-h-screen flex-col bg-paper font-sans text-ink">
      <Navbar />

      <main className="mx-auto w-full max-w-[1280px] min-[1800px]:max-w-[1600px] px-4 sm:px-8 pb-20 pt-12">
        {heading(subtitle)}

        <div
          ref={rowRef}
          role="list"
          aria-label="Trips"
          className="no-scrollbar -mr-4 mt-7 flex snap-x gap-5 overflow-x-auto pb-3 pl-1 pr-4 pt-1 sm:-mr-8 sm:pr-8"
        >
          {trips.map((t, i) => (
            <HomeTripCard
              key={t.id}
              trip={t}
              index={i}
              past={isPast(t)}
              selected={t.id === trip.id}
              country={countryFor(t.destination)}
              weather={cardWeather[t.id] ?? null}
              onSelect={() => selectTrip(t)}
              onOpen={() => openPlan(t)}
              onEdit={canEdit(t) ? () => setEditing(t) : null}
              shared={isSharedTripId(t.id) ? ROLE_LABELS[roleOf(t)] : null}
              onRate={() => router.push(tripPath(t, "rate"))}
            />
          ))}

          <div
            role="listitem"
            className="flex h-[420px] w-[300px] shrink-0 snap-start flex-col gap-3 rounded-md border-2 border-dashed border-field-border p-[22px]"
          >
            <h2 className="font-display text-[clamp(32px,4.5vw,40px)] font-extrabold leading-none">
              Somewhere new?
            </h2>
            <p className="text-ink-muted">
              Pick a destination and your dates, then plan each day.
            </p>
            <Link
              href="/trips/new"
              className="mt-auto rounded-full bg-lagoon p-3.5 text-center font-bold text-white no-underline hover:opacity-90"
            >
              Add trip
            </Link>
          </div>
        </div>

        {/* Selected trip */}
        <section aria-labelledby="next-h" className="mt-14">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2 id="next-h" className="font-display text-[clamp(32px,4.5vw,40px)] font-extrabold leading-tight">
              {sectionTitle}
            </h2>
            <div className="flex flex-wrap items-baseline gap-5">
              {currency && (
                <span className="text-[17px]">
                  <strong>
                    1 {currency.from} = {currency.rate.toFixed(2)} {currency.to}
                  </strong>{" "}
                  <span className="text-ink-muted">today</span>
                </span>
              )}
              <Link href={dayPath(trip, 1)} onClick={() => setActiveTrip(trip.id)} className="font-semibold text-link underline hover:text-ink">
                See the day-by-day plan
              </Link>
            </div>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-2 text-ink-muted">
            <span>
              {stops} stop{stops === 1 ? "" : "s"} planned
              {emptyDays > 0 &&
                `, ${emptyDays} day${emptyDays === 1 ? "" : "s"} with nothing yet`}
              {stayingAt && `. Staying at ${stayingAt}`}.
            </span>
            <span className="flex flex-wrap items-center gap-3 text-sm">
              {isSharedTripId(trip.id) && (
                <span className="rounded-full bg-lagoon-tint px-2.5 py-1 font-semibold text-lagoon-deep">
                  Shared with you, {ROLE_LABELS[roleOf(trip)].toLowerCase()}
                </span>
              )}
              {canEdit(trip) && (
                <button type="button" onClick={() => setEditing(trip)} className="font-semibold text-link underline hover:text-ink">
                  Edit trip
                </button>
              )}
              {confirmDelete ? (
                <>
                  <span className="text-ink">
                    {isSharedTripId(trip.id) ? "Leave this trip? You'll need a new invite to rejoin." : "Delete this trip and its plans?"}
                  </span>
                  <button type="button" onClick={handleDeleteTrip} className="rounded-full bg-danger px-3 py-1 font-semibold text-white">
                    {isSharedTripId(trip.id) ? "Leave trip" : "Delete trip"}
                  </button>
                  <button type="button" onClick={() => setConfirmDelete(false)} className="font-semibold text-link underline">
                    Keep it
                  </button>
                </>
              ) : (
                <button type="button" onClick={() => setConfirmDelete(true)} className="font-semibold text-danger underline">
                  {isSharedTripId(trip.id) ? "Leave trip" : "Delete trip"}
                </button>
              )}
            </span>
          </div>

          <div className="mt-5 grid grid-cols-[repeat(auto-fit,minmax(300px,1fr))] gap-5">
            {/* Weather */}
            <div className="rounded-md border border-line bg-surface p-6">
              <h3 className="mb-4 text-lg font-bold">
                Weather for your {cityName} days{" "}
                <span className="text-sm font-normal text-ink-muted">°{unit}</span>
              </h3>
              {weather && (
                <p className="mb-3 text-sm text-ink-muted">
                  Right now: {formatTemp(weather.temp, unit, true)} and{" "}
                  {weather.condition?.toLowerCase()}
                </p>
              )}
              {tripWeather === undefined ? (
                <p className="text-ink-muted">Loading the weather…</p>
              ) : tripWeather ? (
                <>
                  <ul className="flex flex-col gap-3">
                    {shownWeather.map((w, i) => (
                      <li key={w.date} className="flex items-center gap-3.5">
                        {w.kind === "none" ? (
                          <span className="flex-1 text-ink-muted">
                            {days[i]?.date.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" })}, no data
                          </span>
                        ) : (
                          <>
                            <WeatherIcon condition={w.condition} />
                            <span className="flex-1">
                              {days[i]?.date.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}
                              , {w.condition.toLowerCase()}
                              {w.kind === "typical" && (
                                <span className="text-ink-muted"> (typical)</span>
                              )}
                            </span>
                            <strong className="text-xl">{formatTemp(w.max, unit)}</strong>
                            <span className="w-9 text-ink-muted">{formatTemp(w.min, unit)}</span>
                          </>
                        )}
                      </li>
                    ))}
                  </ul>
                  {weatherDays.length > 7 && (
                    <button
                      type="button"
                      onClick={() => setShowAllWeather((v) => !v)}
                      className="mt-4 font-semibold text-link underline"
                    >
                      {showAllWeather ? "Show fewer days" : `Show all ${weatherDays.length} days`}
                    </button>
                  )}
                  {weatherDays.some((w) => w.kind === "typical") && (
                    <p className="mt-4 text-sm text-ink-muted">
                      Typical days are averages from the same dates in the last
                      3 years. The forecast replaces them about two weeks before.
                    </p>
                  )}
                </>
              ) : (
                <p className="text-ink-muted">The weather isn&apos;t available right now.</p>
              )}
            </div>

            <GoodToKnow destination={trip.destination} timezone={tripWeather?.timezone} />

            <CurrencyCard key={trip.id} destination={trip.destination} onRate={setCurrency} />
          </div>
        </section>

        {/* Day by day */}
        <section aria-labelledby="days-h" className="mt-12">
          <h2 id="days-h" className="font-display text-[clamp(32px,4.5vw,40px)] font-extrabold leading-tight">
            Day by day
          </h2>
          <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {days.map((day, i) => (
              <DayCard
                key={i}
                day={day}
                plan={plans[i] ?? []}
                weather={tripWeather?.days?.[i] ?? null}
                closedCount={
                  (plans[i] ?? []).filter(
                    (p) => openTimesOfDay(p.hours, day.date)?.length === 0,
                  ).length
                }
                onClick={() => {
                  setActiveTrip(trip.id);
                  router.push(dayPath(trip, i + 1));
                }}
              />
            ))}
          </div>
        </section>
      </main>

      <Footer />

      {editing && (
        <EditTripModal
          trip={editing}
          onClose={() => setEditing(null)}
          onSave={(updated) => {
            setEditing(null);
            const all = sortTrips(getTrips());
            setTrips(all);
            loadCardWeather([updated]);
            if (updated.id === trip.id) showTrip(updated);
          }}
        />
      )}
    </div>
  );
}

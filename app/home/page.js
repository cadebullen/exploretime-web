"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  getDaysArray,
  getCityName,
  getCurrencyForCity,
  getDaysUntil,
  dayKey,
} from "@/lib/utils";
import { countryFor, currencyName, CURRENCY_CODES } from "@/lib/countries";
import { openTimesOfDay } from "@/lib/openingHours";
import { formatTemp, useTempUnit } from "@/lib/units";
import {
  getActiveTrip,
  getTrips,
  setActiveTrip,
  deleteTrip,
  dayPath,
  getDayActivities,
  getDayStart,
} from "@/lib/storage";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import DayCard from "@/components/DayCard";
import EditTripModal from "@/components/EditTripModal";
import HomeTripCard from "@/components/HomeTripCard";
import WeatherIcon from "@/components/WeatherIcon";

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
  const [currency, setCurrency] = useState(null); // { from, to, rate }
  const [fromCur, setFromCur] = useState("USD");
  const [toCur, setToCur] = useState(null);
  const [amount, setAmount] = useState("1");
  const [curLoading, setCurLoading] = useState(false);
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

  // Loads the details, currency and weather for the given trip.
  const showTrip = (t, from = fromCur) => {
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
    fetch(`/api/trip-weather?${twParams}`)
      .then((r) => r.json())
      .then((d) => current() && setTripWeather(d.error ? null : d))
      .catch(() => current() && setTripWeather(null));

    const dest = getCurrencyForCity(t.destination);
    setToCur(dest);
    setCurrency(null);
    if (dest && from !== dest) fetchRate(from, dest, current);

    const weatherParams = new URLSearchParams({ city: getCityName(t.destination) });
    if (t.placeId) weatherParams.set("placeId", t.placeId);
    setWeather(null);
    fetch(`/api/weather?${weatherParams}`)
      .then((r) => r.json())
      .then((d) => {
        if (current() && d.temp !== undefined) setWeather(d);
      })
      .catch(() => {});
  };

  const fetchRate = (f, t, current = () => true) => {
    if (!f || !t || f === t) {
      setCurrency(null);
      return;
    }
    setCurLoading(true);
    fetch(`/api/currency?from=${f}&to=${t}`)
      .then((r) => r.json())
      .then((d) => {
        if (current() && d.rate) setCurrency(d);
      })
      .catch(() => {})
      .finally(() => current() && setCurLoading(false));
  };

  // Weather on each trip card: the first day of the trip.
  const loadCardWeather = (list) => {
    list
      .filter((t) => !isPast(t))
      .forEach((t) => {
        const first = dayKey(new Date(t.startDate));
        const params = new URLSearchParams({ start: first, end: first });
        if (t.placeId) params.set("placeId", t.placeId);
        fetch(`/api/trip-weather?${params}`)
          .then((r) => r.json())
          .then((d) => {
            const w = d.days?.[0];
            if (w) setCardWeather((c) => ({ ...c, [t.id]: w }));
          })
          .catch(() => {});
      });
  };

  useEffect(() => {
    const t = getActiveTrip();
    if (!t) {
      router.replace("/onboarding");
      return;
    }
    const all = sortTrips(getTrips());
    setTrips(all);
    showTrip(t, "USD");
    loadCardWeather(all);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router]);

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
      router.replace("/onboarding");
      return;
    }
    setTrips(sortTrips(getTrips()));
    showTrip(next);
  };

  const scrollRow = (dir) =>
    rowRef.current?.scrollBy({ left: dir * 340, behavior: "smooth" });

  if (!trip) return null;

  const cityName = getCityName(trip.destination);
  const country = countryFor(trip.destination);
  const upcoming = trips.filter((t) => !isPast(t));
  const tripPast = isPast(trip);
  const tripNow = !tripPast && getDaysUntil(trip.startDate) <= 0;
  const stops = plans.reduce((n, p) => n + p.length, 0);
  const emptyDays = plans.filter((p) => p.length === 0).length;
  const stayingAt =
    days.map((d) => getDayStart(trip, dayKey(d.date))?.name).find(Boolean) ?? null;

  // Local time at the destination and the difference from here.
  const localTime = (() => {
    const tz = tripWeather?.timezone;
    if (!tz) return null;
    try {
      const now = new Date();
      const fmt = (opts) => now.toLocaleString("en-US", { timeZone: tz, ...opts });
      const there = new Date(fmt({}));
      const here = new Date(now.toLocaleString("en-US"));
      const hours = Math.round(((there - here) / 3600000) * 2) / 2;
      return {
        now: fmt({ hour: "numeric", minute: "2-digit" }),
        diff:
          hours === 0
            ? "Same time as you"
            : `${Math.abs(hours)} hour${Math.abs(hours) === 1 ? "" : "s"} ${hours > 0 ? "ahead of" : "behind"} you`,
      };
    } catch {
      return null;
    }
  })();

  const converted =
    currency && amount ? (parseFloat(amount) * currency.rate).toFixed(2) : null;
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

  const selectClass =
    "rounded-sm border border-field-border bg-surface px-3 py-2.5 text-base text-ink";

  return (
    <div className="flex min-h-screen flex-col bg-paper font-sans text-ink">
      <Navbar />

      <main className="mx-auto w-full max-w-[1280px] px-8 pb-20 pt-12">
        {/* Your trips */}
        <section aria-labelledby="trips-h" className="flex flex-wrap items-end justify-between gap-5">
          <div>
            <h1 id="trips-h" className="font-display text-[64px] font-extrabold leading-none">
              Your trips
            </h1>
            <p className="mt-2.5 text-[17px] text-ink-muted">{subtitle}</p>
          </div>
          <div className="flex items-center gap-2.5">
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

        <div
          ref={rowRef}
          role="list"
          aria-label="Trips"
          className="-mr-8 mt-7 flex snap-x gap-5 overflow-x-auto pb-3 pl-1 pr-8 pt-1"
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
              onEdit={() => setEditing(t)}
            />
          ))}

          <div
            role="listitem"
            className="flex h-[420px] w-[300px] shrink-0 snap-start flex-col gap-3 rounded-md border-2 border-dashed border-field-border p-[22px]"
          >
            <h2 className="font-display text-[40px] font-extrabold leading-none">
              Somewhere new?
            </h2>
            <p className="text-ink-muted">
              Pick a destination and your dates, then plan each day.
            </p>
            <Link
              href="/onboarding"
              className="mt-auto rounded-full bg-lagoon p-3.5 text-center font-bold text-white no-underline hover:opacity-90"
            >
              Add trip
            </Link>
          </div>
        </div>

        {/* Selected trip */}
        <section aria-labelledby="next-h" className="mt-14">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2 id="next-h" className="font-display text-[40px] font-extrabold leading-tight">
              {sectionTitle}
            </h2>
            <div className="flex flex-wrap items-baseline gap-5">
              {currency && toCur && fromCur !== toCur && (
                <span className="text-[17px]">
                  <strong>
                    1 {fromCur} = {currency.rate.toFixed(2)} {toCur}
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
              <button type="button" onClick={() => setEditing(trip)} className="font-semibold text-link underline hover:text-ink">
                Edit trip
              </button>
              {confirmDelete ? (
                <>
                  <span className="text-ink">Delete this trip and its plans?</span>
                  <button type="button" onClick={handleDeleteTrip} className="rounded-full bg-danger px-3 py-1 font-semibold text-white">
                    Delete trip
                  </button>
                  <button type="button" onClick={() => setConfirmDelete(false)} className="font-semibold text-link underline">
                    Keep it
                  </button>
                </>
              ) : (
                <button type="button" onClick={() => setConfirmDelete(true)} className="font-semibold text-danger underline">
                  Delete trip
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

            {/* Good to know */}
            <div className="rounded-md border border-line bg-surface p-6">
              <h3 className="mb-2 text-lg font-bold">
                Good to know in {country?.name ?? cityName}
              </h3>
              <dl>
                {localTime && (
                  <Fact label="Time">
                    {localTime.now} there
                    <span className="block text-sm text-ink-muted">{localTime.diff}</span>
                  </Fact>
                )}
                {country ? (
                  <>
                    <Fact label="Currency">
                      {currencyName(country.currency)} ({country.currency})
                    </Fact>
                    <Fact label="Language">{country.languages}</Fact>
                    <Fact label="Plugs">
                      Type {country.plugs}, {country.voltage}
                    </Fact>
                    <Fact label="Tipping">{country.tipping}</Fact>
                    <Fact label="Emergency">{country.emergency}</Fact>
                    <Fact label="Driving" last>
                      On the {country.drives}
                    </Fact>
                  </>
                ) : (
                  <p className="py-2.5 text-ink-muted">No details for this country yet.</p>
                )}
              </dl>
            </div>

            {/* Currency */}
            <div className="rounded-md border border-line bg-surface p-6">
              <h3 className="mb-4 text-lg font-bold">Convert money</h3>
              <div className="flex flex-wrap items-end gap-2.5">
                <label className="flex flex-col gap-1.5 text-sm font-semibold">
                  From
                  <select
                    value={fromCur}
                    onChange={(e) => {
                      setFromCur(e.target.value);
                      fetchRate(e.target.value, toCur);
                    }}
                    className={selectClass}
                  >
                    {CURRENCY_CODES.map((c) => (
                      <option key={c} value={c}>
                        {c}, {currencyName(c)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1.5 text-sm font-semibold">
                  To
                  <select
                    value={toCur ?? ""}
                    onChange={(e) => {
                      setToCur(e.target.value);
                      fetchRate(fromCur, e.target.value);
                    }}
                    className={selectClass}
                  >
                    {!toCur && <option value="">Choose…</option>}
                    {CURRENCY_CODES.map((c) => (
                      <option key={c} value={c}>
                        {c}, {currencyName(c)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="mt-4 flex flex-col gap-1.5 text-sm font-semibold">
                Amount
                <input
                  type="number"
                  min="0"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className={selectClass}
                />
              </label>
              <div className="mt-4">
                {toCur && fromCur === toCur ? (
                  <p className="text-ink-muted">
                    {country?.currency === toCur
                      ? `The local currency is the ${currencyName(toCur)}, the same as yours.`
                      : "Pick two different currencies to convert."}
                  </p>
                ) : !toCur ? (
                  <p className="text-ink-muted">Pick the local currency to convert to.</p>
                ) : curLoading ? (
                  <p className="text-ink-muted">Getting today&apos;s rate…</p>
                ) : converted !== null ? (
                  <p className="rounded-md bg-lagoon-tint px-4 py-3 text-lagoon-deep">
                    {amount} {fromCur} is{" "}
                    <strong className="font-display text-3xl font-black">
                      {converted}
                    </strong>{" "}
                    {toCur}
                  </p>
                ) : (
                  <p className="text-ink-muted">The rate isn&apos;t available right now.</p>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Day by day */}
        <section aria-labelledby="days-h" className="mt-12">
          <h2 id="days-h" className="font-display text-[40px] font-extrabold leading-tight">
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

function Fact({ label, children, last = false }) {
  return (
    <div
      className={`grid grid-cols-[6rem_1fr] gap-3 py-2.5 ${last ? "" : "border-b border-line-strong"}`}
    >
      <dt className="font-semibold">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

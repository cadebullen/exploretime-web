"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ACCENT,
  getDaysArray,
  getCityName,
  getCurrencyForCity,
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
import TripCard from "@/components/TripCard";
import DayCard from "@/components/DayCard";
import InfoCard from "@/components/InfoCard";
import EditTripModal from "@/components/EditTripModal";
import TripsRow from "@/components/TripsRow";

export default function HomePage() {
  const router = useRouter();
  const [trips, setTrips] = useState([]);
  const [trip, setTrip] = useState(null);
  const [days, setDays] = useState([]);
  const [currency, setCurrency] = useState(null); // { from, to, rate }
  const [fromCur, setFromCur] = useState("USD");
  const [toCur, setToCur] = useState(null); // set after trip loads
  const [amount, setAmount] = useState("1");
  const [curLoading, setCurLoading] = useState(false);
  const [fromSearch, setFromSearch] = useState("USD");
  const [toSearch, setToSearch] = useState("");
  const [showFromDrop, setShowFromDrop] = useState(false);
  const [showToDrop, setShowToDrop] = useState(false);
  const [weather, setWeather] = useState(null); // weather right now
  const [tripWeather, setTripWeather] = useState(undefined); // { timezone, days } | null
  const [plans, setPlans] = useState([]); // planned places per day
  const [unit] = useTempUnit();
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [showEdit, setShowEdit] = useState(false);
  // Incremented on every trip switch so late responses for an old trip are ignored.
  const loadId = useRef(0);

  // Loads the itinerary, currency and weather for the given trip.
  const showTrip = (t, from = fromCur) => {
    const id = ++loadId.current;
    const current = () => id === loadId.current;
    setTrip(t);
    const tripDays = getDaysArray(t.startDate, t.endDate);
    setDays(tripDays);
    setPlans(
      tripDays.map((d) =>
        getDayActivities(t, dayKey(d.date)).filter((p) => p && typeof p === "object"),
      ),
    );

    // Weather for each day of the trip, and the destination's time zone.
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
    setToSearch(dest ?? "");
    setCurrency(null);
    if (dest && from !== dest) {
      setCurLoading(true);
      fetch(`/api/currency?from=${from}&to=${dest}`)
        .then((r) => r.json())
        .then((d) => {
          if (current() && d.rate) setCurrency(d);
        })
        .catch(() => {})
        .finally(() => current() && setCurLoading(false));
    }

    const weatherParams = new URLSearchParams({ city: getCityName(t.destination) });
    if (t.placeId) weatherParams.set("placeId", t.placeId);
    setWeather(null);
    setWeatherLoading(true);
    fetch(`/api/weather?${weatherParams}`)
      .then((r) => r.json())
      .then((d) => {
        if (current() && d.temp !== undefined) setWeather(d);
      })
      .catch(() => {})
      .finally(() => current() && setWeatherLoading(false));
  };

  useEffect(() => {
    const t = getActiveTrip();
    if (!t) {
      router.replace("/onboarding");
      return;
    }
    setTrips(getTrips());
    showTrip(t, "USD");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router]);

  const handleSelectTrip = (id) => {
    if (id === trip?.id) return;
    setActiveTrip(id);
    const next = getTrips().find((t) => t.id === id);
    if (next) showTrip(next);
  };

  const handleDeleteTrip = () => {
    deleteTrip(trip.id);
    const next = getActiveTrip();
    if (!next) {
      router.replace("/onboarding");
      return;
    }
    setTrips(getTrips());
    showTrip(next);
  };

  if (!trip) return null;

  const cityName = getCityName(trip.destination);
  const country = countryFor(trip.destination);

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

  const CURRENCIES = Object.fromEntries(
    CURRENCY_CODES.map((code) => [code, currencyName(code)]),
  );

  const filterCurrencies = (q) => {
    const lower = q.toLowerCase();
    return Object.entries(CURRENCIES).filter(
      ([code, name]) =>
        code.toLowerCase().includes(lower) ||
        name.toLowerCase().includes(lower),
    );
  };

  const fetchRate = (f, t) => {
    if (!f || !t || f === t) return;
    setCurLoading(true);
    fetch(`/api/currency?from=${f}&to=${t}`)
      .then((r) => r.json())
      .then((d) => {
        if (d.rate) setCurrency(d);
      })
      .catch(() => {})
      .finally(() => setCurLoading(false));
  };

  const converted =
    currency && amount ? (parseFloat(amount) * currency.rate).toFixed(2) : null;

  return (
    <>
      <div className="min-h-screen bg-black text-white">
        <Navbar />

        <main className="max-w-[1600px] mx-auto px-6 lg:px-10 2xl:px-16 py-10">
          <div className="flex flex-col lg:flex-row gap-8 items-start">
            {/* ── Main content ── */}
            <div className="flex-1 min-w-0 w-full space-y-8">
              <TripsRow
                trips={trips}
                activeId={trip.id}
                onSelect={handleSelectTrip}
                onAdd={() => router.push("/onboarding")}
              />

              {/* Hero */}
              <TripCard
                key={trip.id}
                trip={trip}
                dayCount={days.length}
                summary={{
                  stops: plans.reduce((n, p) => n + p.length, 0),
                  emptyDays: plans.filter((p) => p.length === 0).length,
                  stayingAt:
                    days
                      .map((d) => getDayStart(trip, dayKey(d.date))?.name)
                      .find(Boolean) ?? null,
                }}
                onEdit={() => setShowEdit(true)}
                onDelete={handleDeleteTrip}
              />

              {/* Itinerary grid */}
              <section>
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-xs font-semibold text-white/40 uppercase tracking-widest">
                    Itinerary — {days.length} day{days.length !== 1 ? "s" : ""}
                  </h2>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-3">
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
                      onClick={() => router.push(dayPath(trip, i + 1))}
                    />
                  ))}
                </div>
              </section>
            </div>

            {/* ── Right sidebar ── */}
            <aside className="w-full lg:w-80 shrink-0 space-y-3">
              <InfoCard title="Currency">
                {/* From / To currency search */}
                <div className="flex items-center gap-2 mb-3">
                  {/* From */}
                  <div className="relative flex-1">
                    <input
                      type="text"
                      value={fromSearch}
                      placeholder={fromCur}
                      onChange={(e) => {
                        setFromSearch(e.target.value);
                        setShowFromDrop(true);
                      }}
                      onFocus={() => {
                        setFromSearch("");
                        setShowFromDrop(true);
                      }}
                      onBlur={() =>
                        setTimeout(() => {
                          setShowFromDrop(false);
                          setFromSearch(fromCur);
                        }, 150)
                      }
                      className="w-full bg-white/10 border border-white/15 rounded-lg px-2 py-1.5 text-xs text-white placeholder-white/40 outline-none focus:border-[#FF9F43] transition-colors"
                    />
                    {showFromDrop && (
                      <ul className="absolute z-50 top-full mt-1 left-0 right-0 bg-zinc-900 border border-white/15 rounded-lg max-h-44 overflow-y-auto shadow-xl">
                        {filterCurrencies(fromSearch).map(([code, name]) => (
                          <li
                            key={code}
                            onMouseDown={() => {
                              setFromCur(code);
                              setFromSearch(code);
                              setShowFromDrop(false);
                              fetchRate(code, toCur);
                            }}
                            className="flex items-center justify-between gap-2 px-3 py-2 hover:bg-white/10 cursor-pointer"
                          >
                            <span className="text-xs font-bold font-mono text-white">
                              {code}
                            </span>
                            <span className="text-[11px] text-white/35 truncate">
                              {name}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <span className="text-white/30 text-xs shrink-0">→</span>

                  {/* To */}
                  <div className="relative flex-1">
                    <input
                      type="text"
                      value={toSearch}
                      placeholder={toCur ?? ""}
                      onChange={(e) => {
                        setToSearch(e.target.value);
                        setShowToDrop(true);
                      }}
                      onFocus={() => {
                        setToSearch("");
                        setShowToDrop(true);
                      }}
                      onBlur={() =>
                        setTimeout(() => {
                          setShowToDrop(false);
                          setToSearch(toCur ?? "");
                        }, 150)
                      }
                      className="w-full bg-white/10 border border-white/15 rounded-lg px-2 py-1.5 text-xs text-white placeholder-white/40 outline-none focus:border-[#FF9F43] transition-colors"
                    />
                    {showToDrop && (
                      <ul className="absolute z-50 top-full mt-1 left-0 right-0 bg-zinc-900 border border-white/15 rounded-lg max-h-44 overflow-y-auto shadow-xl">
                        {filterCurrencies(toSearch).map(([code, name]) => (
                          <li
                            key={code}
                            onMouseDown={() => {
                              setToCur(code);
                              setToSearch(code);
                              setShowToDrop(false);
                              fetchRate(fromCur, code);
                            }}
                            className="flex items-center justify-between gap-2 px-3 py-2 hover:bg-white/10 cursor-pointer"
                          >
                            <span className="text-xs font-bold font-mono text-white">
                              {code}
                            </span>
                            <span className="text-[11px] text-white/35 truncate">
                              {name}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>

                {/* Amount input */}
                <input
                  type="number"
                  min="0"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="w-full bg-white/10 border border-white/15 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-[#FF9F43] transition-colors mb-3"
                  placeholder="Amount"
                />

                {/* Result */}
                {toCur && fromCur === toCur ? (
                  <p className="text-sm text-white/60">
                    {country?.currency === toCur
                      ? `The local currency is the ${currencyName(toCur)}, the same as yours.`
                      : "Pick two different currencies to convert."}
                  </p>
                ) : !toCur ? (
                  <p className="text-sm text-white/60">
                    Pick the local currency to convert to.
                  </p>
                ) : curLoading ? (
                  <div className="flex items-center gap-2 text-white/30 text-sm">
                    <div className="w-3 h-3 border-2 border-white/20 border-t-white/60 rounded-full animate-spin" />
                    Fetching rate…
                  </div>
                ) : converted !== null ? (
                  <div className="flex items-baseline gap-1.5 flex-wrap">
                    <span className="text-white/50 text-sm">
                      {amount} {fromCur} =
                    </span>
                    <span
                      className="text-2xl font-bold"
                      style={{ color: ACCENT }}
                    >
                      {converted}
                    </span>
                    <span className="text-sm font-semibold text-white/60">
                      {toCur}
                    </span>
                  </div>
                ) : null}
              </InfoCard>

              <InfoCard title={`Weather · ${cityName}`}>
                {weather && (
                  <p className="text-xs text-white/50 mb-3">
                    Right now: {weather.icon} {formatTemp(weather.temp, unit, true)},{" "}
                    <span className="lowercase">{weather.condition}</span>
                  </p>
                )}
                {tripWeather === undefined ? (
                  <div className="flex items-center gap-2 text-white/30 text-sm">
                    <div className="w-3 h-3 border-2 border-white/20 border-t-white/60 rounded-full animate-spin" />
                    Loading your trip&apos;s weather…
                  </div>
                ) : tripWeather ? (
                  <>
                    <ul className="max-h-80 overflow-y-auto -mx-1 px-1 divide-y divide-white/5">
                      {tripWeather.days.map((w, i) => (
                        <li key={w.date} className="flex items-center gap-2 py-1.5 text-xs">
                          <span className="w-16 shrink-0 text-white/50">
                            {days[i]?.date.toLocaleDateString("en-US", {
                              weekday: "short",
                              day: "numeric",
                            })}
                          </span>
                          {w.kind === "none" ? (
                            <span className="text-white/30">No data</span>
                          ) : (
                            <>
                              <span className="text-base leading-none" title={w.condition}>
                                {w.icon}
                              </span>
                              <span className={w.kind === "typical" ? "text-white/60" : "text-white"}>
                                <span className="font-semibold">{formatTemp(w.max, unit)}</span>{" "}
                                <span className="text-white/40">{formatTemp(w.min, unit)}</span>
                              </span>
                              <span className="ml-auto text-white/40 truncate">
                                {w.kind === "forecast"
                                  ? w.rainChance !== null && `${w.rainChance}% rain`
                                  : w.rainyYears > 0
                                    ? `rain ${w.rainyYears}/${w.years} yrs`
                                    : "typical"}
                              </span>
                            </>
                          )}
                        </li>
                      ))}
                    </ul>
                    {tripWeather.days.some((w) => w.kind === "typical") && (
                      <p className="mt-3 text-[11px] leading-relaxed text-white/35">
                        &quot;Typical&quot; days are averages from the same dates in
                        the last 3 years. The forecast replaces them about two
                        weeks before.
                      </p>
                    )}
                  </>
                ) : (
                  <p className="text-xs text-white/30">Weather unavailable</p>
                )}
              </InfoCard>

              <InfoCard title={`Good to know · ${country?.name ?? cityName}`}>
                <dl className="space-y-2.5 text-xs">
                  {localTime && (
                    <Fact label="Time">
                      {localTime.now} there
                      {localTime.diff && (
                        <span className="block text-white/45">{localTime.diff}</span>
                      )}
                    </Fact>
                  )}
                  {country ? (
                    <>
                      <Fact label="Currency">
                        {currencyName(country.currency)} ({country.currency})
                      </Fact>
                      <Fact label="Language">{country.languages}</Fact>
                      <Fact label="Plugs">
                        Type {country.plugs} · {country.voltage}
                      </Fact>
                      <Fact label="Tipping">{country.tipping}</Fact>
                      <Fact label="Emergency">{country.emergency}</Fact>
                      <Fact label="Driving">On the {country.drives}</Fact>
                    </>
                  ) : (
                    <p className="text-white/40">
                      No details for this country yet.
                    </p>
                  )}
                </dl>
              </InfoCard>
            </aside>
          </div>
        </main>
      </div>

      {showEdit && (
        <EditTripModal
          trip={trip}
          onClose={() => setShowEdit(false)}
          onSave={(updated) => {
            setShowEdit(false);
            setTrips(getTrips());
            showTrip(updated);
          }}
        />
      )}
    </>
  );
}

function Fact({ label, children }) {
  return (
    <div className="grid grid-cols-[5.5rem_1fr] gap-2">
      <dt className="text-white/40">{label}</dt>
      <dd className="text-white/80">{children}</dd>
    </div>
  );
}

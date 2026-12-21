"use client";

import dynamic from "next/dynamic";
import WhenVisible from "@/components/WhenVisible";
import { useKeyed } from "@/lib/useClient";
import { cachedJson, TTL } from "@/lib/apiCache";
import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import GoodToKnow from "@/components/GoodToKnow";
import CurrencyCard from "@/components/CurrencyCard";
import GettingAroundCard from "@/components/GettingAroundCard";
import SelfCareCard from "@/components/SelfCareCard";
import { cityForDay } from "@/lib/tripCities";
import WeatherIcon from "@/components/WeatherIcon";
import TripTabs from "@/components/TripTabs";
import { DeviceOnlyBanner } from "@/components/States";
import { useAuth } from "@/components/AuthProvider";
import { roleOf, canEdit, accountTripId, suggest, ROLE_LABELS } from "@/lib/tripSharing";
import { friendlyError } from "@/lib/social";
import { SYNCED_EVENT } from "@/lib/sync";
import { countryFor } from "@/lib/countries";
import DayActivities from "@/components/DayActivities";
import { getDaysArray, dayKey } from "@/lib/utils";
import { placeToStop } from "@/lib/tripPlan";
import { formatTemp, useTempUnit } from "@/lib/units";
import {
  findTripBySlug,
  setActiveTrip,
  dayPath,
  tripPath,
  getDayActivities,
  saveDayActivities,
  getTripActivityProfile,
  saveTripActivityProfile,
  getDayStart,
  saveDayStart,
  getDayMeta,
  saveDayMeta,
} from "@/lib/storage";

// Loaded when first opened, so the day page itself downloads less.
const EditTripModal = dynamic(() => import("@/components/EditTripModal"));
const ShareTripModal = dynamic(() => import("@/components/ShareTripModal"));
const SuggestionsPanel = dynamic(() => import("@/components/SuggestionsPanel"));

export default function DayDetailsPage() {
  const params = useParams();
  const router = useRouter();

  const [trip, setTrip] = useState(null);
  const [days, setDays] = useState([]);
  const [saved, setSaved] = useState([]); // places added to this day
  const [start, setStart] = useState(null); // starting point for this day
  const [dayStartMin, setDayStartMin] = useState(9 * 60);
  const [unit] = useTempUnit();
  const [editing, setEditing] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [travel, setTravel] = useState({ travelMode: "BEST", legModes: {} });
  const [plannedCounts, setPlannedCounts] = useState({}); // day number -> stops

  const [weatherTry, setWeatherTry] = useState(0); // bumped by "Try again"
  const [plannedElsewhere, setPlannedElsewhere] = useState({}); // place id -> [day numbers]
  const [profile, setProfile] = useState(null);


  const { supabase, user } = useAuth();
  const [suggestedIds, setSuggestedIds] = useState(() => new Set());
  const [suggestNote, setSuggestNote] = useState(null);
  const [suggestTick, setSuggestTick] = useState(0);
  const [pending, setPending] = useState(0);

  const dayNumber = Number(params.day);
  const slug = params.trip;

  // Loads the trip and this day's plan from storage. Runs again when a sync
  // brings changes from another device.
  useEffect(() => {
    const load = () => {
    const t = findTripBySlug(slug);
    if (!t) {
      router.replace("/trips");
      return;
    }
    setActiveTrip(t.id);

    const allDays = getDaysArray(t.startDate, t.endDate);
    if (
      !Number.isInteger(dayNumber) ||
      dayNumber < 1 ||
      dayNumber > allDays.length
    ) {
      router.replace("/trips");
      return;
    }

    setTrip(t);
    setDays(allDays);

    const selected = allDays[dayNumber - 1];
    // Older versions saved ids of generic suggestions; keep only real places.
    const stored = getDayActivities(t, dayKey(selected.date));
    setSaved(stored.filter((item) => item && typeof item === "object"));
    setStart(getDayStart(t, dayKey(selected.date)));
    const meta = getDayMeta(t, dayKey(selected.date));
    setDayStartMin(meta.startTime ?? 9 * 60);
    setTravel({ travelMode: meta.travelMode ?? "BEST", legModes: meta.legModes ?? {} });

    // Which places are already planned on the trip's other days.
    const elsewhere = {};
    allDays.forEach((d, i) => {
      if (i === dayNumber - 1) return;
      getDayActivities(t, dayKey(d.date)).forEach((item) => {
        if (!item || typeof item !== "object") return;
        (elsewhere[item.id] ??= []).push(i + 1);
      });
    });
    setPlannedElsewhere(elsewhere);

    // How many stops each day has, for the day tabs.
    const counts = {};
    allDays.forEach((d, i) => {
      counts[i + 1] = getDayActivities(t, dayKey(d.date)).filter(
        (item) => item && typeof item === "object",
      ).length;
    });
    setPlannedCounts(counts);
    setProfile(getTripActivityProfile(t));
    };
    load();
    window.addEventListener(SYNCED_EVENT, load);
    return () => window.removeEventListener(SYNCED_EVENT, load);
  }, [dayNumber, slug, router]);

  const selectedDay = useMemo(() => {
    if (!days.length || !Number.isInteger(dayNumber)) return null;
    return days[dayNumber - 1] ?? null;
  }, [days, dayNumber]);

  // Day tabs show this day's live count.
  const tabCounts = Number.isInteger(dayNumber) ? { ...plannedCounts, [dayNumber]: saved.length } : plannedCounts;

  // Weather for this day: the forecast when it's close enough, otherwise
  // typical weather for the date from past years.
  const here = trip ? cityForDay(trip, dayNumber) : null;
  const weatherQuery = trip && selectedDay ? new URLSearchParams({ date: dayKey(selectedDay.date), ...(here.placeId ? { placeId: here.placeId } : {}) }).toString() : null;
  const weatherKey = weatherQuery && `${weatherQuery}#${weatherTry}`;
  const [dayWeather, setWeatherFor] = useKeyed(weatherKey, undefined); // undefined = loading, null = no forecast
  useEffect(() => {
    if (!weatherKey) return;
    let cancelled = false;
    cachedJson(`/api/day-weather?${weatherQuery}`, { ttl: TTL.long })
      .then((d) => !cancelled && setWeatherFor(weatherKey, d.error ? null : d))
      .catch(() => !cancelled && setWeatherFor(weatherKey, null));
    return () => {
      cancelled = true;
    };
  }, [weatherKey, weatherQuery, setWeatherFor]);

  // Real places for the day's city, based on the chosen interests.
  const interestsKey = (profile?.interests ?? []).join(",");
  // Ideas are the slowest thing on the page. With stops already planned
  // they're further down, so load them as the reader gets near them;
  // with an empty day they're what you need first.
  const [ideasNear, setIdeasNear] = useState(false);
  const wantIdeas = ideasNear || saved.length === 0;
  useEffect(() => {
    if (wantIdeas) return;
    const el = document.getElementById("ideas-h");
    if (!el || typeof IntersectionObserver === "undefined") {
      const t = setTimeout(() => setIdeasNear(true), 0);
      return () => clearTimeout(t);
    }
    const io = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setIdeasNear(true), { rootMargin: "800px" });
    io.observe(el);
    return () => io.disconnect();
  });
  const placesQuery =
    wantIdeas && trip && profile && (canEdit(trip) || roleOf(trip) === "suggester") ? new URLSearchParams({ city: here.name, interests: interestsKey, ...(here.placeId ? { placeId: here.placeId } : {}) }).toString() : null;
  const [placesResult, setPlacesFor] = useKeyed(placesQuery, null); // { places } | { error }
  const places = placesResult?.places ?? [];
  const placesLoading = Boolean(placesQuery) && !placesResult;
  const placesError = placesResult?.error ?? null;
  useEffect(() => {
    if (!placesQuery) return;
    let cancelled = false;
    cachedJson(`/api/recommendations?${placesQuery}`, { ttl: TTL.long })
      .then((d) => {
        if (cancelled) return;
        setPlacesFor(placesQuery, d.error ? { places: [], error: d.error } : { places: d.places ?? [] });
      })
      .catch(() => !cancelled && setPlacesFor(placesQuery, { places: [], error: "Couldn't reach the server." }));
    return () => {
      cancelled = true;
    };
  }, [placesQuery, setPlacesFor]);

  const toggleSave = (place) => {
    if (!trip || !selectedDay) return;
    if (!canEdit(trip)) {
      // Suggesters: suggest adding it. Taking stops off is in the panel.
      if (roleOf(trip) !== "suggester" || saved.some((p) => p.id === place.id) || suggestedIds.has(place.id)) return;
      const tripId = trip.accountId ?? accountTripId(trip.id);
      if (!supabase || !tripId) return;
      setSuggestedIds((s) => new Set(s).add(place.id));
      suggest(supabase, tripId, { kind: "add_stop", day: dayKey(selectedDay.date), stop: placeToStop(place) })
        .then(() => {
          setSuggestNote(`Suggested ${place.name}. The organizer will see it.`);
          setSuggestTick((n) => n + 1);
        })
        .catch((e) => {
          setSuggestedIds((s) => {
            const n = new Set(s);
            n.delete(place.id);
            return n;
          });
          setSuggestNote(friendlyError(e));
        });
      return;
    }

    const next = saved.some((p) => p.id === place.id)
      ? saved.filter((p) => p.id !== place.id)
      : [
          ...saved,
          placeToStop(place),
        ];

    setSaved(next);
    saveDayActivities(trip, dayKey(selectedDay.date), next);
  };

  // Places saved before places carried coordinates: look them up once and
  // store them, so they can appear on the map.
  const missingKey = saved
    .filter((p) => !p.location)
    .map((p) => p.id)
    .join(",");
  useEffect(() => {
    if (!missingKey || !trip || !canEdit(trip) || !selectedDay) return;
    let cancelled = false;
    cachedJson(`/api/place-locations?ids=${encodeURIComponent(missingKey)}`, { ttl: TTL.day })
      .then(({ locations = {} }) => {
        if (cancelled || Object.keys(locations).length === 0) return;
        setSaved((current) => {
          const next = current.map((p) =>
            p.location || !locations[p.id] ? p : { ...p, location: locations[p.id] },
          );
          saveDayActivities(trip, dayKey(selectedDay.date), next);
          return next;
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [missingKey, trip, selectedDay]);

  // Sets (or removes) this day's starting point. With applyToOtherDays, days
  // of the trip that have no starting point get the same one.
  const changeStart = (next, applyToOtherDays) => {
    if (!trip || !selectedDay || !canEdit(trip)) return;
    setStart(next);
    saveDayStart(trip, dayKey(selectedDay.date), next);
    if (next && applyToOtherDays) {
      days.forEach((d) => {
        const key = dayKey(d.date);
        if (!getDayStart(trip, key)) saveDayStart(trip, key, next);
      });
    }
  };

  // Food stops: look up booking info (reservations, website, phone) once.
  const needsDetailsKey = saved
    .filter((p) => p.category === "Food" && !p.detailsFetched)
    .map((p) => p.id)
    .join(",");
  useEffect(() => {
    if (!needsDetailsKey || !trip || !canEdit(trip) || !selectedDay) return;
    let cancelled = false;
    Promise.all(
      needsDetailsKey.split(",").map((id) =>
        cachedJson(`/api/place-details?id=${encodeURIComponent(id)}`, { ttl: TTL.day })
          .then((d) => [id, d.place ?? null])
          .catch(() => [id, null]),
      ),
    ).then((pairs) => {
      if (cancelled) return;
      const found = Object.fromEntries(pairs.filter(([, place]) => place));
      if (Object.keys(found).length === 0) return;
      setSaved((current) => {
        const next = current.map((p) => {
          const d = found[p.id];
          if (!d) return p;
          return {
            ...p,
            website: p.website ?? d.website,
            phone: p.phone ?? d.phone,
            phoneIntl: p.phoneIntl ?? d.phoneIntl,
            reservable: d.reservable,
            hours: p.hours ?? d.hours,
            location: p.location ?? d.location,
            detailsFetched: true,
          };
        });
        saveDayActivities(trip, dayKey(selectedDay.date), next);
        return next;
      });
    });
    return () => {
      cancelled = true;
    };
  }, [needsDetailsKey, trip, selectedDay]);

  const changeDayStart = (min) => {
    if (!trip || !selectedDay || !canEdit(trip)) return;
    setDayStartMin(min);
    const key = dayKey(selectedDay.date);
    saveDayMeta(trip, key, { ...getDayMeta(trip, key), startTime: min });
  };

  const changeTravel = (next) => {
    if (!trip || !selectedDay || !canEdit(trip)) return;
    setTravel(next);
    const key = dayKey(selectedDay.date);
    saveDayMeta(trip, key, { ...getDayMeta(trip, key), ...next });
  };

  // Moves (or copies) a planned place to another day of the trip.
  const moveToDay = (place, targetDay, copy) => {
    if (!trip || !selectedDay || !canEdit(trip)) return;
    const target = days[targetDay - 1];
    if (!target) return;
    const targetKey = dayKey(target.date);
    const targetPlan = getDayActivities(trip, targetKey).filter(
      (item) => item && typeof item === "object",
    );
    const alreadyThere = targetPlan.some((p) => p.id === place.id);
    if (!alreadyThere) {
      saveDayActivities(trip, targetKey, [...targetPlan, { ...place, fixedTime: null }]);
    }
    setPlannedCounts((c) => ({
      ...c,
      [targetDay]: targetPlan.length + (alreadyThere ? 0 : 1),
    }));
    setPlannedElsewhere((e) => ({
      ...e,
      [place.id]: [...new Set([...(e[place.id] ?? []), targetDay])].sort((a, b) => a - b),
    }));
    if (!copy) {
      const next = saved.filter((p) => p.id !== place.id);
      setSaved(next);
      saveDayActivities(trip, dayKey(selectedDay.date), next);
    }
  };

  const reorderPlan = (next) => {
    if (!trip || !selectedDay || !canEdit(trip)) return;
    setSaved(next);
    saveDayActivities(trip, dayKey(selectedDay.date), next);
  };

  const handleSaveProfile = (nextProfile) => {
    if (!trip || !canEdit(trip)) return;
    setProfile(nextProfile);
    saveTripActivityProfile(trip, nextProfile);
  };

  if (!trip || !selectedDay) return null;

  const city = cityForDay(trip, dayNumber).name.split(",")[0];
  const country = countryFor(trip.destination);
  const where = country?.name ?? trip.destination.split(",").pop().trim();
  const NUMBERS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty"];
  const dayCountWord = NUMBERS[days.length] ?? String(days.length);
  const first = days[0].date;
  const last = days[days.length - 1].date;
  const dateSentence =
    first.getMonth() === last.getMonth() && first.getFullYear() === last.getFullYear()
      ? `${first.toLocaleDateString("en-US", { month: "long" })} ${first.getDate()} to ${last.getDate()}, ${last.getFullYear()}`
      : `${first.toLocaleDateString("en-US", { month: "long", day: "numeric" })} to ${last.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}`;
  const weekday = selectedDay.date.toLocaleDateString("en-US", { weekday: "long" });
  const tileTone = (condition = "") =>
    /rain|drizzle|shower|storm|thunder|snow/i.test(condition)
      ? "bg-lagoon-tint"
      : /clear|sun/i.test(condition)
        ? "bg-marigold-tint"
        : "bg-paper";

  const asideCards = (
    <>
      <GoodToKnow destination={trip.destination} timezone={dayWeather?.timezone} variant="ink" />

      <div className="rounded-md border border-line bg-surface p-[22px]">
        <h2 className="mb-3.5 text-lg font-bold">
          Weather in {city} on {weekday}{" "}
          <span className="text-sm font-normal text-ink-muted">°{unit}</span>
        </h2>
        {dayWeather === undefined ? (
          <p className="text-ink-muted">Loading the weather…</p>
        ) : dayWeather?.blocks ? (
          <div className="grid grid-cols-3 gap-2.5 text-center">
            {["Morning", "Afternoon", "Evening"].map((b) => {
              const w = dayWeather.blocks[b];
              return (
                <div key={b} className={`rounded-sm px-1.5 py-3 ${tileTone(w?.condition)}`}>
                  <p className="text-sm text-ink-muted">{b}</p>
                  <div className="mt-1 flex justify-center">
                    <WeatherIcon condition={w?.condition} size={24} />
                  </div>
                  <p className="font-display text-[34px] font-extrabold leading-tight">
                    {formatTemp(w?.temp, unit)}
                  </p>
                  <p className="text-[13px]">{w?.condition}</p>
                  {w?.rainChance >= 20 && (
                    <p className="text-[13px] text-ink-muted">{w.rainChance}% rain</p>
                  )}
                </div>
              );
            })}
          </div>
        ) : dayWeather ? (
          <div className={`flex items-center gap-4 rounded-sm px-4 py-3 ${tileTone(dayWeather.condition)}`}>
            <WeatherIcon condition={dayWeather.condition} size={36} />
            <div>
              <p className="font-display text-[34px] font-extrabold leading-tight">
                {formatTemp(dayWeather.max, unit)}{" "}
                <span className="text-2xl text-ink-muted">{formatTemp(dayWeather.min, unit)}</span>
              </p>
              <p className="text-[13px]">{dayWeather.condition}</p>
            </div>
          </div>
        ) : (
          <div role="status">
            <p className="text-ink-muted">The forecast didn&apos;t load. Your plan is saved; only the weather is missing.</p>
            <button type="button" onClick={() => setWeatherTry((n) => n + 1)} className="mt-3 min-h-11 rounded-full border border-link px-5 font-bold text-link hover:bg-lagoon-tint">
              Try again
            </button>
          </div>
        )}
        {dayWeather?.kind === "typical" && (
          <p className="mt-3 text-sm text-ink-muted">
            Typical for {selectedDay.date.toLocaleDateString("en-US", { month: "long", day: "numeric" })}, from the
            last {dayWeather.years} years. It rained on {dayWeather.rainyYears} of
            them. The forecast appears about two weeks before.
          </p>
        )}
      </div>

      <CurrencyCard destination={trip.destination} />
      <WhenVisible minHeight={200}>
        <GettingAroundCard start={start} stops={saved} imperial={unit === "F"} />
      </WhenVisible>
      <WhenVisible minHeight={200}>
      <SelfCareCard
        city={cityForDay(trip, dayNumber).name}
        placeId={cityForDay(trip, dayNumber).placeId}
        start={start}
        planned={saved.map((p) => p.id)}
        onAdd={canEdit(trip) ? (p) => toggleSave({ ...p, timeBlock: "Afternoon" }) : null}
        imperial={unit === "F"}
      />
      </WhenVisible>
    </>
  );

  return (
    <div className="flex min-h-screen flex-col bg-paper font-sans text-ink">
      <Navbar />

      {/* Trip band */}
      <div className="bg-lagoon text-[#F1F4F2]">
        <div className="mx-auto max-w-[1280px] min-[1800px]:max-w-[1600px] px-4 sm:px-8 pt-2">
          <TripTabs trip={trip} current="plan" />
          <div className="h-6" />
          <Link href="/trips" className="font-semibold text-on-lagoon-muted no-underline hover:text-[#F1F4F2] print:hidden">
            Back to all trips
          </Link>
          <div className="mt-2 flex flex-wrap items-end justify-between gap-5">
            <div>
              <h1 className="font-display font-black uppercase text-[clamp(72px,11vw,140px)] leading-[0.8]">
                {city}
              </h1>
              <p className="mt-3.5 text-lg">
                {dateSentence}. {dayCountWord.charAt(0).toUpperCase() + dayCountWord.slice(1)} day{days.length === 1 ? "" : "s"} in {where}.
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5 print:hidden">
              {roleOf(trip) !== "owner" && (
                <span className="inline-flex min-h-11 items-center rounded-full bg-white/15 px-[18px] font-semibold text-[#F1F4F2]">
                  Shared with you, {ROLE_LABELS[roleOf(trip)].toLowerCase()}
                </span>
              )}
              {canEdit(trip) && (
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="rounded-full bg-[#F1F4F2] px-[22px] py-[13px] font-bold text-lagoon"
              >
                Edit trip
              </button>
              )}
              {roleOf(trip) === "owner" && (
              <button
                type="button"
                onClick={() => setSharing(true)}
                className="inline-flex min-h-11 items-center rounded-full border border-[#9CCFCB] px-[22px] font-semibold text-[#F1F4F2] hover:bg-white/10"
              >
                {trip.visibility === "public" ? "Shared with everyone" : trip.visibility === "followers" ? "Shared with followers" : "Share"}
              </button>
              )}
              {canEdit(trip) && pending > 0 && (
                <a href="#sugg-h" className="inline-flex min-h-11 items-center gap-2 rounded-full bg-marigold px-[18px] font-bold text-[#132238] no-underline">
                  {pending} suggestion{pending === 1 ? "" : "s"}
                </a>
              )}
              <Link
                href={tripPath(trip, "import-export")}
                className="inline-flex min-h-11 items-center rounded-full border border-[#9CCFCB] px-[22px] font-semibold text-[#F1F4F2] no-underline hover:bg-white/10"
              >
                Import or export
              </Link>
            </div>
          </div>

          {/* Day tabs */}
          <nav aria-label="Days of this trip" className="no-scrollbar mt-8 flex gap-1 overflow-x-auto print:hidden">
            {days.map((d, i) => {
              const n = i + 1;
              const active = n === dayNumber;
              const count = tabCounts[n] ?? 0;
              return (
                <Link
                  key={n}
                  href={dayPath(trip, n)}
                  aria-current={active ? "page" : undefined}
                  className={`shrink-0 rounded-t-md px-5 py-3.5 text-left no-underline ${
                    active ? "bg-paper text-ink-muted" : "text-on-lagoon-muted hover:bg-white/10"
                  }`}
                >
                  <strong className={`block text-base ${active ? "text-ink" : "text-[#F1F4F2]"}`}>
                    Day {n}
                  </strong>
                  {d.date.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}
                  <span className="block text-[13px]">
                    {count ? `${count} stop${count === 1 ? "" : "s"}` : "Nothing planned yet"}
                  </span>
                </Link>
              );
            })}
          </nav>
        </div>
      </div>

      <main className="mx-auto w-full max-w-[1280px] min-[1800px]:max-w-[1600px] px-4 sm:px-8 pb-20 pt-10">
        <DeviceOnlyBanner city={trip.destination.split(",")[0]} />
        <DayActivities
          places={places}
          placesLoading={placesLoading}
          placesError={placesError}
          city={cityForDay(trip, dayNumber).name.split(",")[0]}
          dayIndex={dayNumber - 1}
          date={selectedDay.date}
          saved={saved}
          plannedElsewhere={plannedElsewhere}
          onToggleSave={toggleSave}
          onReorder={reorderPlan}
          start={start}
          onStartChange={changeStart}
          tripPlaceId={trip.placeId ?? null}
          dayStartMin={dayStartMin}
          onDayStartChange={changeDayStart}
          dayWeather={dayWeather || null}
          plannerProps={{
            travelMode: travel.travelMode,
            legModes: travel.legModes,
            onTravelChange: changeTravel,
            tripDays: days.map((d, i) => ({
              n: i + 1,
              label: `Day ${i + 1}, ${d.date.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}`,
            })),
            dayNumber,
            onMoveToDay: moveToDay,
            tripName: trip.destination.split(",")[0],
            reserveHref: (p) => `${tripPath(trip, "reserve")}?day=${dayNumber}&stop=${encodeURIComponent(p.id)}`,
          }}
          profile={profile}
          onSaveProfile={handleSaveProfile}
          planTitle={`${selectedDay.label}, ${weekday}`}
          aside={asideCards}
          mode={canEdit(trip) ? "edit" : roleOf(trip) === "suggester" ? "suggest" : "view"}
          suggestedIds={suggestedIds}
          belowPlan={
            user && (canEdit(trip) ? trip.accountId || accountTripId(trip.id) : roleOf(trip) === "suggester") ? (
              <SuggestionsPanel
                trip={trip}
                days={days}
                currentKey={dayKey(selectedDay.date)}
                saved={saved}
                mode={canEdit(trip) ? "edit" : "suggest"}
                onCount={setPending}
                refreshKey={suggestTick}
              />
            ) : null
          }
        />
        {suggestNote && (
          <p role="status" className="fixed bottom-5 left-1/2 z-40 -translate-x-1/2 rounded-full bg-ink-surface px-5 py-3 font-semibold text-[#F1F4F2] shadow-pop">
            {suggestNote}{" "}
            <button type="button" onClick={() => setSuggestNote(null)} className="ml-2 underline">
              OK
            </button>
          </p>
        )}
      </main>

      <Footer />

      {sharing && (
        <ShareTripModal trip={trip} onClose={() => setSharing(false)} onChanged={(t) => setTrip((cur) => ({ ...cur, visibility: t.visibility, cloudId: t.cloudId }))} />
      )}
      {editing && (
        <EditTripModal
          trip={trip}
          onClose={() => setEditing(false)}
          onSave={(updated) => {
            setEditing(false);
            // Dates or the city may have changed, so reload at the new address.
            const total = getDaysArray(updated.startDate, updated.endDate).length;
            window.location.assign(dayPath(updated, Math.min(dayNumber, total)));
          }}
        />
      )}
    </div>
  );
}

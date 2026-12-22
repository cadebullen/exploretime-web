"use client";

import dynamic from "next/dynamic";
import { useKeyed, useStored } from "@/lib/useClient";
import { cachedJson, readApi, TTL } from "@/lib/apiCache";
import { useState, useRef, useEffect, useMemo } from "react";
import "react-day-picker/dist/style.css";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import PopularTrips from "@/components/PopularTrips";
import HeroMap from "@/components/HeroMap";
import { useAuth } from "@/components/AuthProvider";
import { useCommunityTrips } from "@/lib/useCommunityTrips";
import { useCityPhotoSet } from "@/lib/useCityPhoto";
import { addTrip, getTrips, tripPath } from "@/lib/storage";
import { nextRange } from "@/lib/utils";
import { getDefaultVisibility, loadPrefs } from "@/lib/notifyPrefs";

// The calendar loads the first time it opens.
const DayPicker = dynamic(() => import("react-day-picker").then((m) => m.DayPicker), { loading: () => <p className="p-4 text-ink-muted">Loading calendar…</p> });

const HOME_AIRPORT_KEY = "homeAirport"; // display preference, shared with Flights
const HOME_CITY_KEY = "homeCity"; // { name, main, placeId }, stays in this browser

const ticketField = "w-full truncate bg-transparent text-left text-xl font-bold text-ink outline-none placeholder:font-semibold placeholder:text-ink-muted";

// A city search (Google Places) without a box, for a cell of the boarding
// pass. value: { name, main, placeId } | null.
function CityField({ id, label, value, onPick, onType, placeholder, onRateLimit }) {
  const [text, setText] = useState(value?.name ?? "");
  const [options, setOptions] = useState([]);
  const timer = useRef(null);
  // Show a picked place; clearing the value while typing keeps the text.
  const [shownValue, setShownValue] = useState(value);
  if (value !== shownValue) {
    setShownValue(value);
    if (value) setText(value.name);
  }

  const search = (q) => {
    clearTimeout(timer.current);
    if (!q.trim()) return setOptions([]);
    timer.current = setTimeout(async () => {
      try {
        const data = await readApi(await fetch(`/api/places?input=${encodeURIComponent(q)}`));
        if (data.rateLimited) onRateLimit?.(data.error);
        setOptions(data.predictions ?? []);
      } catch {
        setOptions([]);
      }
    }, 300);
  };

  return (
    <>
      <label htmlFor={id} className="text-sm font-semibold text-ink-muted">
        {label}
      </label>
      <input
        id={id}
        type="text"
        autoComplete="off"
        placeholder={placeholder}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          onType?.();
          search(e.target.value);
        }}
        onBlur={() => setTimeout(() => setOptions([]), 150)}
        className={ticketField}
      />
      {options.length > 0 && (
        <ul className="absolute left-0 right-0 top-full z-30 mt-1 overflow-hidden rounded-md border border-line bg-surface shadow-pop">
          {options.map((s) => (
            <li key={s.place_id}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onPick({ name: s.description, main: s.structured_formatting?.main_text ?? s.description.split(",")[0], placeId: s.place_id });
                  setOptions([]);
                }}
                className="w-full border-b border-line px-4 py-3 text-left last:border-0 hover:bg-paper"
              >
                <span className="block font-semibold">{s.structured_formatting?.main_text ?? s.description}</span>
                <span className="block text-sm text-ink-muted">{s.structured_formatting?.secondary_text}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

const fmt = (date) => (date ? date.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }) : "");

// Headline size that keeps the city's longest word on one line.
function headlineSize(text) {
  const longest = Math.max(...text.split(/\s+/).map((w) => w.length), 1);
  if (longest <= 6) return "clamp(80px,13vw,168px)";
  if (longest <= 9) return "clamp(64px,10vw,140px)";
  return "clamp(48px,7.5vw,112px)";
}

// Add a trip (/trips/new). The hero is a dark world map with pins where
// travelers shared trips; picking a destination flies the map there, then a
// photo of the city fades in and the headline becomes its name. The form is
// a boarding pass. Below: postcards from travelers and what you get.
export default function NewTripPage() {
  const router = useRouter();
  const { configured, user, supabase } = useAuth();
  const shared = useCommunityTrips(30);
  const [destination, setDestination] = useState(null); // { name, main, placeId }
  const [focus, setFocusFor] = useKeyed(destination?.placeId ?? null, null); // { lat, lng } of the destination
  const [from, setFrom] = useStored(() => {
    try {
      return JSON.parse(localStorage.getItem(HOME_CITY_KEY) ?? "null");
    } catch {
      return null;
    }
  }, [], null); // home city, optional
  const [range, setRange] = useState({ from: undefined, to: undefined });
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [error, setError] = useState("");
  const [hasTrips] = useStored(() => getTrips().length > 0, [], false);
  const photo = useCityPhotoSet(destination?.placeId);
  // The photo fades in once its moment comes (keyed, so a new photo starts hidden).
  const photoKey = photo ? `${photo.src}|${focus ? "map" : ""}` : null;
  const [shownPhoto, setShownPhoto] = useState(null);
  const photoIn = Boolean(photoKey) && shownPhoto === photoKey;

  // Signed in, new trips start with the account's default visibility.
  useEffect(() => {
    if (user && supabase) loadPrefs(supabase, user);
  }, [user, supabase]);

  // Where the picked city is, so the map can fly there.
  useEffect(() => {
    if (!destination?.placeId) return;
    let cancelled = false;
    const id = destination.placeId;
    cachedJson(`/api/place-locations?ids=${encodeURIComponent(id)}`, { ttl: TTL.day })
      .then((d) => !cancelled && setFocusFor(id, d.locations?.[id] ?? null))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [destination, setFocusFor]);

  // Let the map fly first, then fade the photo in over it.
  useEffect(() => {
    if (!photoKey) return;
    const t = setTimeout(() => setShownPhoto(photoKey), focus ? 2000 : 300);
    return () => clearTimeout(t);
  }, [photoKey, focus]);

  const pins = useMemo(
    () =>
      (shared.trips ?? [])
        .filter((t) => shared.coords[t.place_id])
        .map((t) => ({ id: t.id, ...shared.coords[t.place_id], label: t.destination.split(",")[0] })),
    [shared],
  );

  // Remember the home city, and its airport code for the Flights page.
  const pickFrom = (v) => {
    setFrom(v);
    try {
      localStorage.setItem(HOME_CITY_KEY, JSON.stringify(v));
    } catch {}
    fetch(`/api/flights/places?term=${encodeURIComponent(v.main)}`)
      .then(readApi)
      .then((d) => {
        const code = (d.places ?? []).find((p) => p.type === "city") ?? d.places?.[0];
        if (code) localStorage.setItem(HOME_AIRPORT_KEY, JSON.stringify(code));
      })
      .catch(() => {});
  };

  const start = (e) => {
    e.preventDefault();
    if (!destination) return setError("Pick a destination from the list.");
    if (!range.from || !range.to) return setError("Pick your first and last day.");
    const trip = addTrip({
      destination: destination.name,
      placeId: destination.placeId,
      startDate: range.from.toISOString(),
      endDate: range.to.toISOString(),
      ...(getDefaultVisibility() !== "private" ? { visibility: getDefaultVisibility() } : {}),
    });
    router.push(tripPath(trip, "setup"));
  };

  const days = range.from && range.to ? Math.round((range.to - range.from) / 86400000) + 1 : null;
  const city = destination?.main ?? null;
  const headline = city ?? "Where to next?";
  const field = ticketField;
  const cell = "relative flex flex-col gap-1 border-line px-5 py-4 focus-within:bg-lagoon-tint";

  const calendar = calendarOpen && (
    <div className="absolute left-0 top-full z-30 mt-1 rounded-md border border-line bg-surface p-3 shadow-pop">
      <DayPicker
        mode="range"
        selected={range}
        onSelect={(_s, day) => {
          setError("");
          setRange((r) => {
            const next = nextRange(r, day);
            if (next.from && next.to) setCalendarOpen(false);
            return next;
          });
        }}
        disabled={{ before: new Date() }}
        showOutsideDays
        className="et-calendar et-calendar--ds font-sans"
      />
    </div>
  );

  return (
    <div className="flex min-h-screen flex-col bg-paper font-sans text-ink">
      <Navbar />

      <section className="relative isolate z-10 bg-lagoon text-[#F1F4F2]">
        {/* Layers: map, then the city photo, then a tint so text stays readable.
            Only these are clipped, so the calendar and lists can hang below. */}
        <div aria-hidden="true" className="absolute inset-0 -z-10 overflow-hidden">
        <HeroMap pins={pins} focus={focus} className="absolute inset-0 opacity-60" />
        {photo && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={photo.src}
            srcSet={photo.srcSet}
            fetchPriority="high"
            decoding="async"
            sizes="100vw"
            alt=""
            className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-[1200ms] ${photoIn ? "opacity-100" : "opacity-0"}`}
          />
        )}
        <div
          aria-hidden="true"
          className="absolute inset-0 transition-[background] duration-700"
          style={{
            background: photoIn
              ? "linear-gradient(90deg, rgba(8,54,54,.92) 0%, rgba(8,54,54,.6) 45%, rgba(8,54,54,.2) 100%)"
              : "linear-gradient(90deg, rgba(11,110,110,.95) 0%, rgba(11,110,110,.75) 50%, rgba(11,110,110,.35) 100%)",
          }}
        />
        </div>

        <div className="mx-auto max-w-[1280px] px-4 pb-16 pt-[72px] min-[1800px]:max-w-[1600px] sm:px-8">
          <h1
            key={headline}
            aria-live="polite"
            className="et-rise max-w-[11ch] font-display font-black uppercase leading-[0.8] [overflow-wrap:anywhere]"
            style={{ fontSize: headlineSize(headline) }}
          >
            {headline}
          </h1>
          {city ? (
            <p className="mt-6 max-w-[46ch] text-xl leading-normal">
              {days
                ? `${fmt(range.from)} to ${fmt(range.to)}, ${days} day${days === 1 ? "" : "s"}. Ready when you are.`
                : `${destination.name.split(",").slice(1).join(",").trim() || "Good choice"}. Now pick your dates.`}
            </p>
          ) : (
            <p className="mt-6 max-w-[46ch] text-xl leading-normal">
              Add a destination and your dates. You&apos;ll get a day-by-day plan, the forecast, money tips, and ideas
              that match your style.
            </p>
          )}

          {/* The boarding pass */}
          <form aria-label="Start a trip" onSubmit={start} className="relative isolate mt-9 flex max-w-[1040px] flex-col text-ink md:flex-row">
            {/* Paper with notches on its own layer, so the mask doesn't clip the pop-up lists. */}
            <span aria-hidden="true" className="absolute inset-0 -z-10 drop-shadow-[0_10px_24px_rgba(19,34,56,.35)]">
              <span className="et-ticket block h-full w-full rounded-md bg-paper ring-1 ring-inset ring-line" />
            </span>
            <div className="grid flex-1 grid-cols-1 sm:grid-cols-2">
              <div className={`${cell} border-b sm:border-r`}>
                <CityField id="sfrom" label="From, optional" value={from} onPick={pickFrom} placeholder="Your home city" onRateLimit={setError} />
              </div>

              <div className={`${cell} border-b`}>
                <CityField
                  id="sdest"
                  label="To"
                  value={destination}
                  onPick={(v) => {
                    setDestination(v);
                    setError("");
                  }}
                  onType={() => {
                    setDestination(null);
                    setError("");
                  }}
                  placeholder="City or country"
                  onRateLimit={setError}
                />
              </div>

              {[
                ["Depart", range.from, "sdep"],
                ["Return", range.to, "sret"],
              ].map(([label, date, id], i) => (
                <div key={id} className={`${cell} ${i === 0 ? "border-b sm:border-b-0 sm:border-r" : ""}`}>
                  <span id={`${id}-l`} className="text-sm font-semibold text-ink-muted">
                    {label}
                  </span>
                  <button
                    type="button"
                    id={`${id}-v`}
                    aria-labelledby={`${id}-l ${id}-v`}
                    aria-expanded={calendarOpen}
                    onClick={() => setCalendarOpen((o) => !o)}
                    className={`${field} ${date ? "" : "font-semibold text-ink-muted"}`}
                  >
                    {date ? fmt(date) : "Pick a day"}
                  </button>
                  {i === 0 && calendar}
                </div>
              ))}
            </div>

            {/* Stub, past the perforation */}
            <div className="flex flex-col justify-between gap-4 border-t-2 border-dashed border-line p-5 md:w-[230px] md:border-l-2 md:border-t-0">
              <div>
                <p className="text-sm font-semibold text-ink-muted">Trip length</p>
                {days ? (
                  <>
                    <p className="font-display text-[44px] font-black leading-none">{days}</p>
                    <p className="text-sm text-ink-muted">{days === 1 ? "day" : "days"}</p>
                  </>
                ) : (
                  <p className="mt-1 text-[15px] text-ink-muted">Shows here once you pick your days.</p>
                )}
              </div>
              <button type="submit" className="min-h-[52px] w-full rounded-full bg-marigold px-6 text-[17px] font-bold text-[#132238] hover:opacity-90">
                Start planning
              </button>
            </div>
          </form>
          {error && (
            <p role="alert" className="mt-3 font-semibold text-marigold">
              {error}
            </p>
          )}

          <p className="mt-4 text-[15px] text-[#F1F4F2]/85">
            {user ? (
              "Your trips are saved to your account."
            ) : configured ? (
              <>
                No account needed. Your trips are saved in this browser, or{" "}
                <Link href="/signup?next=/trips/new" className="font-bold text-[#F1F4F2]">
                  sign up
                </Link>{" "}
                to keep them on every device.
              </>
            ) : (
              "No account needed. Your trips are saved in this browser."
            )}
            {hasTrips && (
              <>
                {" "}
                <Link href="/trips" className="font-bold text-[#F1F4F2]">
                  See your trips
                </Link>
              </>
            )}
          </p>
          {pins.length > 0 && !city && (
            <p className="mt-2 text-sm text-[#F1F4F2]/75">The yellow dots are places travelers shared trips to lately.</p>
          )}
        </div>
      </section>

      <main className="mx-auto w-full max-w-[1280px] px-4 pb-20 pt-14 min-[1800px]:max-w-[1600px] sm:px-8">
        <PopularTrips shared={shared} />

        <section aria-label="What you get" className="grid grid-cols-[repeat(auto-fit,minmax(280px,1fr))] gap-8 border-t border-line pt-10">
          {[
            ["A plan for every day", "Pick what you're into and your budget. Each day gets a route map, opening hours and booking links."],
            ["The practical stuff in one place", "Forecast, currency converter, local time, plugs, tipping and emergency numbers."],
            ["Ideas that fit you", "Suggestions for each part of the day, matched to your trip style and what's open."],
          ].map(([t, d]) => (
            <div key={t}>
              <h3 className="text-xl font-bold">{t}</h3>
              <p className="mt-2 leading-relaxed text-ink-muted">{d}</p>
            </div>
          ))}
        </section>
      </main>

      <Footer />
    </div>
  );
}

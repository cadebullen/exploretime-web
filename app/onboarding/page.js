"use client";

import { readApi } from "@/lib/apiCache";
import { useState, useRef, useCallback, useEffect } from "react";
import { DayPicker } from "react-day-picker";
import "react-day-picker/dist/style.css";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { PlaceholderTag } from "@/components/Placeholder";
import { addTrip, getTrips, tripPath } from "@/lib/storage";
import { nextRange } from "@/lib/utils";

function fmt(date) {
  return date ? date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "";
}

// The design's "First visit" screen: a lagoon hero with the start-a-trip form,
// then community trips (placeholder) and what you get.
export default function OnboardingPage() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState([]);
  const [destination, setDestination] = useState(null); // { name, placeId }
  const [range, setRange] = useState({ from: undefined, to: undefined });
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [error, setError] = useState("");
  const [hasTrips, setHasTrips] = useState(false);
  const debounce = useRef(null);

  useEffect(() => setHasTrips(getTrips().length > 0), []);

  const fetchSuggestions = useCallback((text) => {
    clearTimeout(debounce.current);
    if (!text.trim()) {
      setSuggestions([]);
      return;
    }
    debounce.current = setTimeout(async () => {
      try {
        const res = await fetch(`/api/places?input=${encodeURIComponent(text)}`);
        const data = await readApi(res);
        if (data.rateLimited) setError(data.error);
        setSuggestions(data.predictions ?? []);
      } catch {
        setSuggestions([]);
      }
    }, 300);
  }, []);

  const start = (e) => {
    e.preventDefault();
    if (!destination) return setError("Pick a destination from the list.");
    if (!range.from || !range.to) return setError("Pick your first and last day.");
    const trip = addTrip({
      destination: destination.name,
      placeId: destination.placeId,
      startDate: range.from.toISOString(),
      endDate: range.to.toISOString(),
    });
    router.push(tripPath(trip, "setup"));
  };

  const dateLabel = !range.from
    ? "Pick dates"
    : !range.to
      ? `${fmt(range.from)} to …`
      : `${fmt(range.from)} to ${fmt(range.to)}`;

  return (
    <div className="flex min-h-screen flex-col bg-paper font-sans text-ink">
      <Navbar />

      <section className="bg-lagoon text-[#F1F4F2]">
        <div className="mx-auto max-w-[1280px] px-4 sm:px-8 pb-16 pt-[72px]">
          <h1 className="max-w-[9ch] font-display text-[clamp(80px,13vw,168px)] font-black uppercase leading-[0.8]">
            Where to next?
          </h1>
          <p className="mt-6 max-w-[46ch] text-xl leading-normal">
            Add a destination and your dates. You&apos;ll get a day-by-day plan,
            the forecast, money tips, and ideas that match your style.
          </p>

          <form
            aria-label="Start a trip"
            onSubmit={start}
            className="mt-9 flex max-w-[980px] flex-wrap items-end gap-3.5 rounded-md bg-paper p-[18px] text-ink"
          >
            <div className="relative flex flex-[2_1_260px] flex-col gap-1.5">
              <label htmlFor="sdest" className="text-sm font-semibold">
                Destination
              </label>
              <input
                id="sdest"
                type="text"
                autoComplete="off"
                placeholder="City or country"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setDestination(null);
                  setError("");
                  fetchSuggestions(e.target.value);
                }}
                className="rounded-sm border border-field-border bg-surface px-3.5 py-3 text-lg text-ink placeholder-ink-muted"
              />
              {suggestions.length > 0 && (
                <ul className="absolute left-0 right-0 top-full z-30 mt-1 overflow-hidden rounded-md border border-line bg-surface shadow-pop">
                  {suggestions.map((s) => (
                    <li key={s.place_id}>
                      <button
                        type="button"
                        onClick={() => {
                          setDestination({ name: s.description, placeId: s.place_id });
                          setQuery(s.description);
                          setSuggestions([]);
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
            </div>

            <div className="relative flex flex-[1_1_240px] flex-col gap-1.5">
              <span className="text-sm font-semibold" id="sdates-l">
                Dates
              </span>
              <button
                type="button"
                aria-labelledby="sdates-l"
                aria-expanded={calendarOpen}
                onClick={() => setCalendarOpen((o) => !o)}
                className={`rounded-sm border border-field-border bg-surface px-3.5 py-3 text-left text-lg ${range.from ? "text-ink" : "text-ink-muted"}`}
              >
                {dateLabel}
              </button>
              {calendarOpen && (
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
              )}
            </div>

            <button
              type="submit"
              className="min-h-[52px] rounded-full bg-marigold px-7 text-[17px] font-bold text-[#132238] hover:opacity-90"
            >
              Start planning
            </button>
            {error && (
              <p role="alert" className="w-full font-semibold text-marigold-ink">
                {error}
              </p>
            )}
          </form>

          <p className="mt-4 text-[15px] text-on-lagoon-muted">
            No account needed. Your trips are saved in this browser.
            {hasTrips && (
              <>
                {" "}
                <Link href="/home" className="font-bold text-[#F1F4F2]">
                  Back to your trips
                </Link>
              </>
            )}
          </p>
        </div>
      </section>

      <main className="mx-auto w-full max-w-[1280px] px-4 sm:px-8 pb-20 pt-14">
        {/* PLACEHOLDER: community trips need the community backend. */}
        <section aria-labelledby="pop-h">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2 id="pop-h" className="font-display text-[clamp(34px,5vw,44px)] font-extrabold leading-tight">
              Trips people are copying this week
            </h2>
            <Link href="/community" className="font-semibold text-link">
              Browse the community
            </Link>
          </div>
          <PlaceholderTag className="mt-2" />
          <div className="mt-5 grid grid-cols-[repeat(auto-fit,minmax(260px,1fr))] gap-5">
            {["bg-[var(--lagoon-tint)]", "bg-marigold-tint", "bg-booked-tint"].map((bg, i) => (
              <div key={i}>
                <div className={`flex h-[220px] items-center justify-center rounded-md text-sm text-ink-muted ${bg}`}>
                  [PHOTO OF CITY]
                </div>
                <p className="mt-3 font-display text-[clamp(34px,5vw,44px)] font-black uppercase leading-[0.9]">[CITY]</p>
                <p className="mt-1.5 text-ink-muted">[N] days by [TRAVELER NAME]</p>
              </div>
            ))}
          </div>
        </section>

        <section aria-label="What you get" className="mt-16 grid grid-cols-[repeat(auto-fit,minmax(280px,1fr))] gap-8 border-t border-line pt-10">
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

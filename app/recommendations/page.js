"use client";

import { useIsClient, useKeyed, useStored } from "@/lib/useClient";
import { cachedJson, TTL } from "@/lib/apiCache";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import PageShell from "@/components/PageShell";
import TripStyleWizard from "@/components/TripStyleWizard";
import { PlaceCard, scorePlace } from "@/components/DayActivities";
import { DIETS, MAX_DIETS } from "@/lib/placeCategories";
import {
  getTrips,
  getActiveTrip,
  setActiveTrip,
  getTripActivityProfile,
  saveTripActivityProfile,
  getDayActivities,
  saveDayActivities,
  getTripData,
  saveTripData,
  dayPath,
} from "@/lib/storage";
import { INTEREST_OPTIONS, BUDGET_OPTIONS, VIBE_OPTIONS, SOCIAL_OPTIONS, normalizeProfile, DEFAULT_PROFILE } from "@/lib/tripStyle";
import { tripDays, placeToStop, shortDate } from "@/lib/tripPlan";
import { card, chip, h1, h2, input, btnOutline } from "@/lib/ui";

const short = (iso) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });

// The design's "Recommendations": pick a trip, tune the trip style, then get
// ideas for each day that still has room. Uses the same suggestions and
// scoring as the day page.
export default function RecommendationsPage() {
  const [trips] = useStored(getTrips, [], []);
  const [trip, setTrip] = useState(null);
  const [profile, setProfile] = useState(null);
  const [editing, setEditing] = useState(false);
  const [days, setDays] = useState([]);
  const [needs, setNeeds] = useState({ diets: [], access: null }); // saved per trip

  // The trip you were last looking at, once the browser has loaded.
  const isClient = useIsClient();
  const [started, setStarted] = useState(false);
  if (isClient && !started) {
    setStarted(true);
    setTrip(getActiveTrip() ?? getTrips()[0] ?? null);
  }

  // A different trip loads its style, days and needs.
  const [loadedFor, setLoadedFor] = useState(null);
  if (trip && trip !== loadedFor) {
    setLoadedFor(trip);
    setProfile(normalizeProfile(getTripActivityProfile(trip) ?? DEFAULT_PROFILE));
    setDays(tripDays(trip));
    const n = getTripData(trip, "needs", null);
    setNeeds({ diets: Array.isArray(n?.diets) ? n.diets : [], access: n?.access ?? null });
  }

  const saveNeeds = (next) => {
    setNeeds(next);
    saveTripData(trip, "needs", next);
  };

  const interestsKey = profile?.interests.join(",");
  const dietsKey = needs.diets.join(",");
  const query = useMemo(() => {
    if (!trip || !interestsKey) return null;
    const params = new URLSearchParams({ city: trip.destination, interests: interestsKey });
    if (trip.placeId) params.set("placeId", trip.placeId);
    if (dietsKey) params.set("diets", dietsKey);
    if (needs.access) params.set("access", needs.access);
    return params.toString();
  }, [trip, interestsKey, dietsKey, needs.access]);
  const [result, setFor] = useKeyed(query, null); // { places } | { error: true }
  const places = result?.places ?? [];
  const status = !query ? "idle" : !result ? "loading" : result.error ? "error" : "idle"; // idle | loading | error
  useEffect(() => {
    if (!query) return;
    let cancelled = false;
    cachedJson(`/api/recommendations?${query}`, { ttl: TTL.long })
      .then((d) => {
        if (cancelled) return;
        if (d.error) throw new Error(d.error);
        setFor(query, { places: d.places ?? [] });
      })
      .catch(() => !cancelled && setFor(query, { error: true }));
    return () => {
      cancelled = true;
    };
  }, [query, setFor]);

  const saveProfile = (next) => {
    setProfile(next);
    saveTripActivityProfile(trip, next);
  };

  const planned = useMemo(() => new Set(days.flatMap((d) => d.stops.map((s) => s.id))), [days]);
  const ranked = useMemo(
    () => (profile ? [...places].filter((p) => !planned.has(p.id)).sort((a, b) => scorePlace(b, profile) - scorePlace(a, profile)) : []),
    [places, profile, planned],
  );
  const openDays = days.filter((d) => d.stops.length < 4);
  const fullDays = days.filter((d) => d.stops.length >= 4);

  const addToDay = (day, place) => {
    const plan = getDayActivities(trip, day.key);
    if (plan.some((p) => p.id === place.id)) return;
    saveDayActivities(trip, day.key, [...plan, placeToStop(place)]);
    setDays(tripDays(trip));
  };

  if (!trips.length) {
    return (
      <PageShell>
        <h1 className={h1}>Ideas for your trip</h1>
        <p className="mt-3 text-ink-muted">Add a trip first, and ideas that fit your style show up here.</p>
        <Link href="/trips/new" className={`${btnOutline} mt-5`}>Add a trip</Link>
      </PageShell>
    );
  }
  if (!trip || !profile) return null;
  const city = trip.destination.split(",")[0];
  const label = (list, v) => list.find((o) => o.value === v)?.label ?? v;

  return (
    <PageShell>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className={h1}>Ideas for your trip</h1>
        <label className="flex items-center gap-2 font-semibold">
          Trip
          <select
            value={trip.id}
            onChange={(e) => {
              const t = trips.find((x) => x.id === e.target.value);
              setActiveTrip(t.id);
              setTrip(t);
              setEditing(false);
            }}
            className={`${input} w-auto font-normal`}
          >
            {trips.map((t) => (
              <option key={t.id} value={t.id}>
                {t.destination.split(",")[0]}, {short(t.startDate)} to {short(t.endDate)}
              </option>
            ))}
          </select>
        </label>
      </div>

      {editing ? (
        <section className={`${card} mt-8`}>
          <TripStyleWizard
            initial={profile}
            headingLevel="h2"
            onSave={(p) => {
              saveProfile(p);
              setEditing(false);
            }}
            onSkip={() => setEditing(false)}
            skipLabel="Cancel"
          />
        </section>
      ) : (
        <div className="mt-8 flex flex-wrap items-start gap-8">
          <section className="flex-[1_1_320px] space-y-6 rounded-md bg-ink-surface p-6 text-[#F1F4F2]">
            <div>
              <h2 className="text-lg font-bold">Your trip style</h2>
              <p className="mt-2 text-[#C7D2DD]">
                Vibe: <strong className="text-[#F1F4F2]">{label(VIBE_OPTIONS, profile.vibe)}</strong>
                <br />
                Social: <strong className="text-[#F1F4F2]">{label(SOCIAL_OPTIONS, profile.social)}</strong>
              </p>
              <button type="button" onClick={() => setEditing(true)} className="mt-2 font-bold text-marigold underline">
                Edit your answers
              </button>
            </div>
            <fieldset>
              <legend className="font-bold">Budget style</legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {BUDGET_OPTIONS.map((b) => (
                  <button
                    key={b.value}
                    type="button"
                    aria-pressed={profile.budget === b.value}
                    onClick={() => saveProfile({ ...profile, budget: b.value })}
                    className={`min-h-11 rounded-full border px-4 text-sm font-semibold ${profile.budget === b.value ? "border-marigold bg-marigold text-[#132238]" : "border-[#3A4D6B] text-[#F1F4F2]"}`}
                  >
                    {b.label}
                  </button>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend className="font-bold">Dietary needs</legend>
              <p className="text-sm text-[#C7D2DD]">Up to {MAX_DIETS}. Food ideas lean toward places found to cater to them; check with each place.</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {Object.entries(DIETS).map(([id, d]) => {
                  const on = needs.diets.includes(id);
                  const full = !on && needs.diets.length >= MAX_DIETS;
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={on}
                      disabled={full}
                      onClick={() => saveNeeds({ ...needs, diets: on ? needs.diets.filter((x) => x !== id) : [...needs.diets, id] })}
                      className={`min-h-11 rounded-full border px-4 text-sm font-semibold disabled:opacity-40 ${on ? "border-marigold bg-marigold text-[#132238]" : "border-[#3A4D6B] text-[#F1F4F2]"}`}
                    >
                      {d.label}
                    </button>
                  );
                })}
              </div>
            </fieldset>
            <fieldset>
              <legend className="font-bold">Getting around</legend>
              <label className="mt-2 flex min-h-11 cursor-pointer items-center gap-3 text-sm font-semibold">
                <input
                  type="checkbox"
                  checked={needs.access === "step_free"}
                  onChange={(e) => saveNeeds({ ...needs, access: e.target.checked ? "step_free" : null })}
                  className="h-5 w-5 accent-[var(--marigold)]"
                />
                Step-free entrances only
              </label>
              <p className="text-sm text-[#C7D2DD]">Leaves out places known to have steps at the entrance. Many places don&apos;t say, so check before you go.</p>
            </fieldset>
          </section>

          <fieldset className="min-w-0 flex-[999_1_560px]">
            <legend className="text-lg font-bold">Activities you enjoy</legend>
            <p className="text-ink-muted">Same list as your trip setup. Changes here update it too.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {INTEREST_OPTIONS.map((i) => {
                const on = profile.interests.includes(i.id);
                return (
                  <button
                    key={i.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => {
                      const next = on ? profile.interests.filter((x) => x !== i.id) : [...profile.interests, i.id];
                      if (next.length) saveProfile({ ...profile, interests: next });
                    }}
                    className={chip(on)}
                  >
                    {i.label}
                  </button>
                );
              })}
            </div>
          </fieldset>
        </div>
      )}

      <section className="mt-12">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="font-display text-[clamp(34px,5vw,44px)] font-extrabold leading-tight">Day by day</h2>
          <Link href={dayPath(trip, 1)} className="font-semibold text-link">See the full plan</Link>
        </div>
        <p className="text-ink-muted">
          {fullDays.length
            ? `${fullDays.map((d) => d.label).join(", ")} ${fullDays.length === 1 ? "is" : "are"} already full, so these ideas are for your open days.`
            : `Ideas in ${city} for each day, best matches first.`}
        </p>

        {status === "loading" && <p className="mt-6 text-ink-muted">Finding places in {city}…</p>}
        {status === "error" && (
          <p role="alert" className="mt-6 rounded-md bg-marigold-tint px-4 py-3 text-marigold-ink">
            Couldn&apos;t load ideas right now. Check that the Places API is enabled for PLACES_KEY.
          </p>
        )}

        {status === "idle" &&
          openDays.map((d, i) => {
            const items = ranked.slice(i * 3, i * 3 + 3);
            return (
              <div key={d.n} className="mt-8">
                <h3 className={h2}>
                  {d.label}, {shortDate(d.date)}
                  <span className="ml-2 font-normal text-ink-muted">
                    {d.stops.length ? `${d.stops.length} planned` : "Nothing planned yet"}
                  </span>
                </h3>
                {items.length ? (
                  <ul className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {items.map((p) => (
                      <PlaceCard key={p.id} place={p} date={d.date} isSaved={false} onToggle={() => addToDay(d, p)} />
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 text-ink-muted">
                    Nothing left that matches your interests and budget. Turn on more interests above.
                  </p>
                )}
              </div>
            );
          })}
      </section>
    </PageShell>
  );
}

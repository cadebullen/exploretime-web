"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { placeKind, priceLabel, DIETS } from "@/lib/placeCategories";
import {
  hoursLabel,
  openTimesOfDay,
  TIME_RANGE_LABELS,
} from "@/lib/openingHours";
import DayPlanner from "@/components/DayPlanner";
import { shortestOrder } from "@/lib/planOrder";

import { BUDGET_OPTIONS, SOCIAL_OPTIONS, INTEREST_OPTIONS, VIBE_OPTIONS, normalizeProfile, DEFAULT_PROFILE } from "@/lib/tripStyle";
import TripStyleWizard from "@/components/TripStyleWizard";
const BLOCKS = ["Morning", "Afternoon", "Evening"];

const VIBE_CATEGORY_BONUS = {
  "slow-mindful": ["Culture", "Leisure"],
  "fast-electric": ["Culture", "Shopping", "Nightlife"],
  "coastal-sunny": ["Outdoors", "Leisure"],
  "raw-nature": ["Outdoors"],
  "high-octane": ["Food", "Shopping", "Nightlife"],
  "romantic-cozy": ["Food", "Leisure"],
};

const ACTIVITY_CATEGORY_GROUP = {
  food: "social",
  culture: "culture",
  outdoors: "nature",
  shopping: "social",
  leisure: "leisure",
  nightlife: "social",
};

// Score by Google price level (0 = free … 4 = very expensive) for each budget
// style. Places without a price level get a neutral score.
const BUDGET_SCORE_BY_PRICE = {
  "ultra-low": [3, 3, 1, 0, 0],
  low: [3, 2, 2, 0, 0],
  hybrid: [1, 1, 2, 2, 1],
  high: [0, 0, 1, 2, 3],
  "ultra-high": [0, 0, 0, 2, 3],
};

const SOCIAL_CATEGORY_BONUS = {
  solo: ["nature", "leisure", "culture"],
  low: ["culture", "leisure"],
  moderate: ["culture", "leisure", "social"],
  high: ["social", "culture"],
  "ultra-high": ["social"],
};


// Straight-line distance in km.
function km(a, b) {
  const rad = (d) => (d * Math.PI) / 180;
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

// Bonus for places near the day's planned stops or starting point, so the
// day stays compact. 0 when nothing is planned yet.
function proximityBonus(place, anchors) {
  if (!place.location || anchors.length === 0) return 0;
  const nearest = Math.min(...anchors.map((a) => km(a, place.location)));
  if (nearest < 1) return 2.5;
  if (nearest < 3) return 1.5;
  if (nearest < 6) return 0.5;
  if (nearest > 15) return -1.5;
  return 0;
}

// Searches whose places are mostly outdoors.
const OUTDOOR_SEARCHES = new Set([
  "hiking", "national_parks", "wildlife", "caves", "extreme", "camping",
  "stargazing", "roadtrips", "beaches", "surfing", "diving", "cruises",
  "gardens", "morning_sights",
]);

function isOutdoor(place) {
  return place.category === "Outdoors" || OUTDOOR_SEARCHES.has(place.interest);
}

// Whether rain is likely for a time of day: from the forecast when there is
// one, otherwise from past years for that date.
function rainLikely(dayWeather, block) {
  if (!dayWeather) return false;
  const b = dayWeather.blocks?.[block];
  if (b) return b.rainChance >= 60 || (b.wet && b.rainChance >= 40);
  if (dayWeather.kind === "typical") {
    return dayWeather.rainyYears * 2 > dayWeather.years;
  }
  return (dayWeather.rainChance ?? 0) >= 60;
}

export function scorePlace(place, profile) {
  let score = 0;

  // Found by a search for one of the user's interests
  if (profile.interests.includes(place.interest)) score += 3;

  const categoryGroup =
    ACTIVITY_CATEGORY_GROUP[String(place.category).toLowerCase()] ?? "culture";

  if ((VIBE_CATEGORY_BONUS[profile.vibe] ?? []).includes(place.category)) {
    score += 1;
  }

  score +=
    place.priceLevel === null || place.priceLevel === undefined
      ? 1
      : (BUDGET_SCORE_BY_PRICE[profile.budget]?.[place.priceLevel] ?? 0);

  if ((SOCIAL_CATEGORY_BONUS[profile.social] ?? []).includes(categoryGroup)) {
    score += 1;
  }

  // Well-reviewed places first; very few reviews counts against a place.
  if (place.rating >= 4.6) score += 1.5;
  else if (place.rating >= 4.3) score += 1;
  else if (place.rating && place.rating < 3.8) score -= 1;
  if (place.ratingCount < 30) score -= 1;

  return score;
}

const PER_LIST = 6;

// Each day of the trip shows a different window of the ranked list: day 1
// gets the top 6, day 2 the next 6, and so on, wrapping around when the list
// runs out. Each refresh moves the window on by another 6.
function placesForDay(ranked, dayIndex, refreshes = 0) {
  if (ranked.length <= PER_LIST) return ranked;
  const start = ((dayIndex + refreshes) * PER_LIST) % ranked.length;
  return Array.from(
    { length: PER_LIST },
    (_, k) => ranked[(start + k) % ranked.length],
  );
}

export function PlaceCard({ place, date, isSaved, otherDays = [], onToggle, addLabel = "Add", doneLabel = "Added" }) {
  const price = priceLabel(place.priceLevel);
  const hours = date ? hoursLabel(place.hours, date) : null;
  const photoSrc = place.photoName
    ? `/api/place-photo?name=${encodeURIComponent(place.photoName)}&w=480`
    : place.photoRef
      ? `/api/place-photo?ref=${encodeURIComponent(place.photoRef)}&w=480`
      : null;
  return (
    <li className="flex flex-col overflow-hidden rounded-md border border-line bg-surface">
      {/* Fixed-height photo so every card has the same shape */}
      <div className="relative h-44 shrink-0 overflow-hidden bg-line">
        {photoSrc ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={photoSrc}
            alt=""
            loading="lazy"
            className="absolute inset-0 h-full w-full object-cover"
          />
        ) : (
          <span className="absolute inset-0 flex items-center justify-center text-sm text-ink-muted">
            No photo
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col p-4">
        <p className="text-sm text-ink-muted">
          {place.category}
          {price && `, ${price}`}
        </p>
        <h4
          className="mt-1 line-clamp-2 min-h-[2.75rem] text-lg font-bold leading-snug"
          title={place.name}
        >
          {place.name}
        </h4>
        <p className="mt-1 flex h-5 items-center gap-1 text-sm">
          {place.rating ? (
            <>
              <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="#F0B429" stroke="var(--marigold-ink)" strokeWidth="1.5" strokeLinejoin="round"><path d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z" /></svg>
              <span className="font-semibold">{place.rating.toFixed(1)}</span>
              {place.ratingCount > 0 && (
                <span className="text-ink-muted">({place.ratingCount.toLocaleString()} reviews)</span>
              )}
            </>
          ) : (
            <span className="text-ink-muted">No ratings yet</span>
          )}
        </p>
        <p className="mt-1 h-5 truncate text-sm">
          {hours ? (
            <>
              {hours}
              {date && (
                <span className="text-ink-muted">
                  {" "}
                  on {date.toLocaleDateString("en-US", { weekday: "long" })}
                </span>
              )}
            </>
          ) : (
            <span className="text-ink-muted">Hours not listed</span>
          )}
        </p>
        <p className="mt-1 line-clamp-2 min-h-[2.5rem] text-sm text-ink-muted" title={place.address}>
          {place.address}
        </p>
        {(place.diets?.length > 0 || place.accessibility?.entrance === true) && (
          <p className="mt-2 flex flex-wrap gap-1.5">
            {place.diets?.map((d) => (
              <span key={d} title={`Found as ${DIETS[d]?.word ?? d}-friendly. Check with the place.`} className="rounded-full bg-booked-tint px-2.5 py-0.5 text-xs font-bold text-lagoon-deep">
                {DIETS[d]?.label ?? d}-friendly
              </span>
            ))}
            {place.accessibility?.entrance === true && (
              <span className="rounded-full bg-lagoon-tint px-2.5 py-0.5 text-xs font-bold text-lagoon-deep">Step-free entrance</span>
            )}
          </p>
        )}
        <p className="mt-3 h-7">
          {otherDays.length > 0 && (
            <span className="inline-flex items-center rounded-full bg-marigold-tint px-2.5 py-1 text-sm font-bold text-marigold-ink">
              Already planned for Day {otherDays.join(" and ")}
            </span>
          )}
        </p>
        <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-2 pt-3">
          <button
            type="button"
            onClick={() => onToggle(place)}
            aria-pressed={isSaved}
            className={`inline-flex min-h-11 items-center gap-1.5 rounded-full px-5 font-bold ${
              isSaved
                ? "bg-booked-tint text-lagoon-deep"
                : "bg-lagoon text-white hover:opacity-90"
            }`}
          >
            {isSaved && (
              <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l5 5L20 7" /></svg>
            )}
            {isSaved ? doneLabel : addLabel}
          </button>
          <a
            href={place.mapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-link underline hover:text-ink"
          >
            Map
          </a>
          {place.website && (
            <a
              href={place.website}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-link underline hover:text-ink"
            >
              Website
            </a>
          )}
        </div>
      </div>
    </li>
  );
}

export default function DayActivities({
  places = [],
  placesLoading = false,
  placesError = null,
  city = "",
  dayIndex = 0,
  date = null,
  saved = [],
  plannedElsewhere = {},
  onToggleSave,
  onReorder,
  start = null,
  onStartChange,
  tripPlaceId = null,
  dayStartMin = 9 * 60,
  onDayStartChange,
  dayWeather = null,
  plannerProps = {}, // passed straight through to the day planner
  profile,
  onSaveProfile,
  planTitle = "Your plan for this day",
  aside = null, // trip essentials shown beside the plan, as in the design
  // On a trip shared with you: "edit" (owner, editors), "suggest" (ideas get
  // a Suggest button) or "view". Outside "edit" the plan can't be changed.
  mode = "edit",
  suggestedIds = null, // Set of place ids you've suggested (suggest mode)
  belowPlan = null, // e.g. the suggestions panel
}) {
  const editable = mode === "edit";
  const [editingPreferences, setEditingPreferences] = useState(editable && !profile);
  const selectedProfile = normalizeProfile(profile ?? DEFAULT_PROFILE);

  const [timeOfDay, setTimeOfDay] = useState("Morning");
  // How many times each list was refreshed.
  const [refreshes, setRefreshes] = useState({ activity: 0, food: 0 });

  // Planned stops and the starting point, for ranking nearby places higher.
  const anchors = useMemo(
    () =>
      [start?.location, ...saved.map((p) => p.location)].filter(Boolean),
    [start, saved],
  );

  const rainy = rainLikely(dayWeather, timeOfDay);

  // Suggestions for the chosen time of day, as two lists. A place is shown
  // for every time of day it is open on this day's date; places without
  // opening hours use the time of day their search was meant for. Places
  // whose search matches the time of day rank a little higher.
  const lists = useMemo(() => {
    const ranked = places
      .filter((p) => {
        const open = date ? openTimesOfDay(p.hours, date) : null;
        return (open ?? [p.timeBlock]).includes(timeOfDay);
      })
      .map((place) => ({
        place,
        score:
          scorePlace(place, selectedProfile) +
          (place.timeBlock === timeOfDay ? 1 : 0) +
          proximityBonus(place, anchors) +
          (rainy ? (isOutdoor(place) ? -3 : 1) : 0),
      }))
      .sort((a, b) => b.score - a.score)
      .map((item) => item.place);
    const forKind = (kind) => {
      const all = ranked.filter((p) => placeKind(p) === kind);
      return {
        shown: placesForDay(all, dayIndex, refreshes[kind]),
        canRefresh: all.length > PER_LIST,
      };
    };
    return { activity: forKind("activity"), food: forKind("food") };
  }, [places, selectedProfile, timeOfDay, dayIndex, refreshes, date, anchors, rainy]);

  const refreshList = (kind) =>
    setRefreshes((r) => ({ ...r, [kind]: r[kind] + 1 }));

  // "Plan my day for me": fills each time of day up to a simple template
  // with the best-ranked places that are open then, close to each other,
  // and not planned on other days; then puts the day in the shortest order.
  const [beforeAutoPlan, setBeforeAutoPlan] = useState(null);
  const DAY_TEMPLATE = {
    Morning: { food: 1, activity: 1 },
    Afternoon: { activity: 2, food: 1 },
    Evening: { food: 1, activity: 1 },
  };
  const planMyDay = () => {
    const picked = [];
    const used = new Set([
      ...saved.map((p) => p.id),
      ...Object.keys(plannedElsewhere),
    ]);
    const near = [...anchors];
    for (const block of BLOCKS) {
      const blockRainy = rainLikely(dayWeather, block);
      for (const [kind, wanted] of Object.entries(DAY_TEMPLATE[block])) {
        const have = saved.filter(
          (p) => p.timeBlock === block && placeKind(p) === kind,
        ).length;
        for (let k = have; k < wanted; k++) {
          const best = places
            .filter((p) => !used.has(p.id) && placeKind(p) === kind)
            .filter((p) => {
              const open = date ? openTimesOfDay(p.hours, date) : null;
              return (open ?? [p.timeBlock]).includes(block);
            })
            .map((p) => ({
              p,
              score:
                scorePlace(p, selectedProfile) +
                (p.timeBlock === block ? 1.5 : 0) +
                proximityBonus(p, near) +
                (blockRainy ? (isOutdoor(p) ? -3 : 1) : 0),
            }))
            .sort((a, b) => b.score - a.score)[0];
          if (!best) break;
          used.add(best.p.id);
          if (best.p.location) near.push(best.p.location);
          picked.push({ ...best.p, timeBlock: block });
        }
      }
    }
    if (picked.length === 0) return;
    setBeforeAutoPlan(saved);
    onReorder(shortestOrder([...saved, ...picked], start));
  };
  // Any other change to the plan ends the chance to undo.
  const autoPlanKey = useRef(null);
  const savedKey = saved.map((p) => `${p.id}:${p.timeBlock}`).join(",");
  useEffect(() => {
    if (!beforeAutoPlan) {
      autoPlanKey.current = null;
    } else if (autoPlanKey.current === null) {
      autoPlanKey.current = savedKey;
    } else if (autoPlanKey.current !== savedKey) {
      setBeforeAutoPlan(null);
    }
  }, [savedKey, beforeAutoPlan]);
  const undoAutoPlan = () => {
    if (beforeAutoPlan) onReorder(beforeAutoPlan);
    setBeforeAutoPlan(null);
  };

  const savedIds = new Set(saved.map((p) => p.id));

  const openPreferencesEditor = () => setEditingPreferences(true);
  const completePreferences = (next) => {
    onSaveProfile(next);
    setEditingPreferences(false);
  };

  return (
    <div className="space-y-14">
      <div className="flex flex-wrap items-start gap-8">
      <div className="min-w-0 flex-[999_1_560px]">
      {editingPreferences && (
        <section aria-label="Your trip style" className="rounded-md border border-line bg-surface p-6 sm:p-8">
          <TripStyleWizard
            initial={profile}
            headingLevel="h2"
            onSave={completePreferences}
            onSkip={profile ? () => setEditingPreferences(false) : null}
            skipLabel="Cancel"
          />
        </section>
      )}

      {!editingPreferences && (profile || !editable) && (
        <>
          <section aria-labelledby="plan-h">
            <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-3">
              <h2 id="plan-h" className="mr-auto font-display text-[clamp(32px,4.5vw,40px)] font-extrabold leading-tight">
                {planTitle}
              </h2>
              {mode !== "view" && (
                <a href="#ideas-h" className="font-semibold text-link print:hidden">
                  {editable ? "Add activities" : "Suggest activities"}
                </a>
              )}
              {!editable ? null : beforeAutoPlan ? (
                <span className="text-ink-muted">
                  Filled in your day.{" "}
                  <button
                    type="button"
                    onClick={undoAutoPlan}
                    className="font-semibold text-link underline"
                  >
                    Undo
                  </button>
                </span>
              ) : (
                places.length > 0 && (
                  <button
                    type="button"
                    onClick={planMyDay}
                    className="min-h-11 rounded-full bg-lagoon px-5 font-bold text-white hover:opacity-90 print:hidden"
                    title="Adds breakfast, lunch, dinner and a few activities that fit your preferences, then orders them for the shortest route"
                  >
                    {saved.length ? "Fill in the rest of my day" : "Plan my day for me"}
                  </button>
                )
              )}
            </div>
            <fieldset disabled={!editable} className="m-0 min-w-0 border-0 p-0">
            <DayPlanner
              plan={saved}
              onChange={onReorder}
              onRemove={onToggleSave}
              start={start}
              onStartChange={onStartChange}
              tripPlaceId={tripPlaceId}
              date={date}
              dayStartMin={dayStartMin}
              onDayStartChange={onDayStartChange}
              blockWeather={dayWeather?.blocks ?? null}
              {...plannerProps}
            />
            </fieldset>
            {belowPlan && <div className="mt-6">{belowPlan}</div>}
          </section>
        </>
      )}
      </div>

      {aside && (
        <aside aria-label="Trip essentials" className="flex min-w-0 flex-[1_1_320px] flex-col gap-5 print:hidden">
          {aside}
        </aside>
      )}
      </div>

      {!editingPreferences && profile && mode !== "view" && (
        <>
          <section aria-labelledby="ideas-h" className="scroll-mt-6 space-y-8 print:hidden">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 id="ideas-h" className="font-display text-[clamp(32px,4.5vw,40px)] font-extrabold leading-tight">
                  Ideas for this day{city ? ` in ${city}` : ""}
                </h2>
                <p className="text-ink-muted">
                  Matched to your trip style, open at the time you pick.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
              {editable && (
              <button
                type="button"
                onClick={openPreferencesEditor}
                className="min-h-11 rounded-full border border-link px-5 font-bold text-link hover:bg-lagoon-tint"
              >
                Change trip style
              </button>
              )}
              <label className="flex items-center gap-2 text-sm font-semibold">
                Time of day
                <select
                  value={timeOfDay}
                  onChange={(e) => setTimeOfDay(e.target.value)}
                  className="rounded-sm border border-field-border bg-surface px-3 py-2.5 text-base font-normal text-ink"
                >
                  {BLOCKS.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </label>
              </div>
            </div>

            {rainy && !placesLoading && (
              <p role="note" className="rounded-md bg-lagoon-tint px-4 py-3 text-lagoon-deep">
                Rain is likely in the {timeOfDay.toLowerCase()}
                {dayWeather?.kind === "typical" ? " on this date in past years" : ""}
                , so indoor places come first.
              </p>
            )}

            {placesLoading && (
              <p className="text-ink-muted">Finding places that match your trip style…</p>
            )}

            {!placesLoading && placesError && (
              <p role="alert" className="rounded-md bg-marigold-tint px-4 py-3 text-marigold-ink">
                Couldn&apos;t load ideas ({placesError}). Check that PLACES_KEY
                is set and the Places API is enabled, then reload the page.
              </p>
            )}

            {!placesLoading &&
              !placesError &&
              [
                { kind: "activity", title: "Activities" },
                { kind: "food", title: "Food" },
              ].map(({ kind, title }) => (
                <div key={kind}>
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <h3 className="text-lg font-bold">
                      {title}
                      <span className="ml-2 text-sm font-normal text-ink-muted">
                        {TIME_RANGE_LABELS[timeOfDay]}
                      </span>
                    </h3>
                    {lists[kind].canRefresh && (
                      <button
                        type="button"
                        onClick={() => refreshList(kind)}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-link px-4 font-semibold text-link hover:bg-lagoon-tint"
                      >
                        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" /></svg>
                        Show other {kind === "food" ? "food spots" : "activities"}
                      </button>
                    )}
                  </div>
                  {lists[kind].shown.length === 0 ? (
                    <p className="text-ink-muted">
                      {kind === "food"
                        ? `No ${timeOfDay.toLowerCase()} food spots found here. Try another time of day.`
                        : `No ${timeOfDay.toLowerCase()} activities found for your interests. Try another time of day, or add interests with Change preferences.`}
                    </p>
                  ) : (
                    <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                      {lists[kind].shown.map((place) => (
                        <PlaceCard
                          key={place.id}
                          place={place}
                          date={date}
                          isSaved={savedIds.has(place.id) || Boolean(suggestedIds?.has(place.id))}
                          addLabel={editable ? "Add" : "Suggest"}
                          doneLabel={editable || savedIds.has(place.id) ? "Added" : "Suggested"}
                          otherDays={plannedElsewhere[place.id]}
                          onToggle={(p) =>
                            // Plan it for the time of day it was picked for.
                            onToggleSave({ ...p, timeBlock: timeOfDay })
                          }
                        />
                      ))}
                    </ul>
                  )}
                </div>
              ))}
          </section>
        </>
      )}
    </div>
  );
}

"use client";

import { useStored } from "@/lib/useClient";
import { useEffect, useState } from "react";
import Link from "next/link";
import TripShell from "@/components/TripShell";
import PostCard from "@/components/PostCard";
import { useAuth } from "@/components/AuthProvider";
import { feed } from "@/lib/social";
import { localTimeFor } from "@/components/GoodToKnow";
import { useCityGuide } from "@/components/CityGuide";
import { phrasesFor } from "@/lib/phrases";
import { countryFor, currencyName } from "@/lib/countries";
import { getTripData, saveTripData } from "@/lib/storage";
import { useDayWeather } from "@/lib/useDayWeather";
import { btnInk, card, h2, input } from "@/lib/ui";

const TOPICS = ["Getting around", "Money", "Safety", "Food", "Other"];

// The design's "Essentials and tips": country facts in a grid, a short city
// guide from Wikivoyage, useful phrases, and tips. Your own tips are
// saved per trip; tips from other travelers need the community backend.
function Essentials({ trip, days }) {
  const city = trip.destination.split(",")[0];
  const country = countryFor(trip.destination);
  const weather = useDayWeather(trip, days[0]?.date);
  const time = localTimeFor(weather?.timezone);
  const [tips, setTips] = useStored(() => getTripData(trip, "tips", []), [trip], []);
  const guide = useCityGuide(city);
  const phrases = phrasesFor(country?.languages);
  const { supabase } = useAuth();
  const [shared, setShared] = useState([]); // posts about this city from Community
  useEffect(() => {
    if (!supabase) return;
    feed(supabase, { destination: city, limit: 5 }).then(setShared).catch(() => setShared([]));
  }, [supabase, city]);
  const [topic, setTopic] = useState("All");
  const [draft, setDraft] = useState({ topic: TOPICS[0], text: "" });

  const facts = [
    time && ["Time", `${time.now} there`, time.diff],
    country && ["Currency", `${currencyName(country.currency)} (${country.currency})`],
    country && ["Language", country.languages],
    country && ["Plugs", `Type ${country.plugs}`, country.voltage],
    country && ["Tipping", country.tipping],
    country && ["Emergency", country.emergency],
    country && ["Driving", `On the ${country.drives}`],
  ].filter(Boolean);

  const saveTips = (next) => {
    setTips(next);
    saveTripData(trip, "tips", next);
  };
  const shown = topic === "All" ? tips : tips.filter((t) => t.topic === topic);

  return (
    <>
      <section aria-labelledby="gk-h">
        <h2 id="gk-h" className="text-[22px] font-bold">
          Good to know{country ? `: ${country.name}` : ""}
        </h2>
        {facts.length ? (
          <dl className="mt-3.5 grid grid-cols-[repeat(auto-fill,minmax(230px,1fr))] overflow-hidden rounded-md border-l border-t border-line bg-surface">
            {facts.map(([dt, dd, sub]) => (
              <div key={dt} className="border-b border-r border-line px-[18px] py-4">
                <dt className="text-sm text-ink-muted">{dt}</dt>
                <dd className="mt-1 text-lg font-bold">{dd}</dd>
                {sub && <dd className="text-sm text-ink-muted">{sub}</dd>}
              </div>
            ))}
          </dl>
        ) : (
          <p className="mt-3 text-ink-muted">
            We don&apos;t have country facts for this destination yet.
          </p>
        )}
      </section>

      <div className="mt-9 flex flex-wrap items-start gap-12">
        <section aria-labelledby="ess-h" className="min-w-0 flex-[1_1_380px]">
          <h1 id="ess-h" className="font-display text-[clamp(32px,4.5vw,40px)] font-extrabold leading-tight">
            More about {city}
          </h1>
          {guide === undefined ? (
            <p className="mt-3 text-ink-muted">Getting the city guide…</p>
          ) : guide ? (
            <>
              <div className="mt-3">
                {guide.sections.map((sec) => (
                  <div key={sec.label} className="border-t border-field-border py-[18px]">
                    <h3 className="text-[17px] font-bold">{sec.label}</h3>
                    <p className="mt-1.5 leading-relaxed text-ink-muted">{sec.text}</p>
                    <a href={sec.url} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block text-sm font-semibold text-link">
                      Read more
                    </a>
                  </div>
                ))}
              </div>
              <p className="border-t border-field-border pt-3 text-xs text-ink-muted">
                From{" "}
                <a href={guide.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-link">
                  Wikivoyage&apos;s {guide.title} guide
                </a>
                , shared under{" "}
                <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener noreferrer" className="text-link">
                  CC BY-SA
                </a>
                .
              </p>
            </>
          ) : (
            <p className="mt-3 text-ink-muted">
              There&apos;s no travel guide for {city} we can show here.{" "}
              <a href={`https://en.wikivoyage.org/w/index.php?search=${encodeURIComponent(city)}`} target="_blank" rel="noopener noreferrer" className="font-semibold text-link">
                Search Wikivoyage
              </a>
            </p>
          )}
          {phrases && (
            <div className={`${card} mt-5`}>
              <h2 className={`${h2} mb-1.5`}>Useful phrases in {phrases.language}</h2>
              <ul>
                {phrases.phrases.map((p) => (
                  <li key={p.en} className="flex justify-between gap-4 border-b border-line py-2.5 last:border-0">
                    <span className="text-ink-muted">{p.en}</span>
                    <span className="text-right">
                      <strong className="block" lang={phrases.code}>
                        {p.say}
                      </strong>
                      {p.sound && <span className="text-sm text-ink-muted">{p.sound}</span>}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <section aria-labelledby="tips-h" className="min-w-0 flex-[999_1_560px]">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2 id="tips-h" className="font-display text-[clamp(32px,4.5vw,40px)] font-extrabold leading-tight">
              Tips
            </h2>
            <Link href="/community" className="font-semibold text-link">
              See {city} posts in Community
            </Link>
          </div>
          <p className="text-ink-muted">
            Your own notes for this trip{supabase ? ", then what other travelers posted about " + city : ""}.
          </p>

          <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Filter by topic">
            {["All", ...TOPICS].map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={topic === t}
                onClick={() => setTopic(t)}
                className={`min-h-11 rounded-full border px-4 font-semibold ${
                  topic === t ? "border-ink-surface bg-ink-surface text-[#F1F4F2]" : "border-line bg-surface text-ink hover:border-ink"
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          {shown.length ? (
            <ul className="mt-4 border-t border-line">
              {shown.map((t) => (
                <li key={t.id} className="flex items-start justify-between gap-4 border-b border-line py-4">
                  <div>
                    <p className="leading-relaxed">{t.text}</p>
                    <p className="mt-1 text-sm text-ink-muted">You, {t.topic}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => saveTips(tips.filter((x) => x.id !== t.id))}
                    className="text-sm font-semibold text-danger underline"
                  >
                    Delete
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 rounded-md border-2 border-dashed border-field-border px-5 py-6 text-ink-muted">
              No tips{topic === "All" ? "" : ` about ${topic.toLowerCase()}`} yet. Add
              something you want to remember.
            </p>
          )}

          {shared.length > 0 && (
            <div className="mt-8">
              <h3 className="text-lg font-bold">From travelers in Community</h3>
              <div className="mt-3 space-y-4">
                {shared.map((p) => (
                  <PostCard key={p.id} post={p} />
                ))}
              </div>
            </div>
          )}

          <form
            className={`${card} mt-5`}
            onSubmit={(e) => {
              e.preventDefault();
              const text = draft.text.trim();
              if (!text) return;
              saveTips([{ id: `tip:${Date.now()}`, topic: draft.topic, text }, ...tips]);
              setDraft({ ...draft, text: "" });
            }}
          >
            <h3 className="font-bold">Add a {city} tip</h3>
            <div className="mt-3 flex flex-wrap gap-2">
              <select
                aria-label="Topic"
                value={draft.topic}
                onChange={(e) => setDraft({ ...draft, topic: e.target.value })}
                className={`${input} w-auto`}
              >
                {TOPICS.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
              <input
                aria-label="Your tip"
                value={draft.text}
                onChange={(e) => setDraft({ ...draft, text: e.target.value })}
                placeholder="Something you don't want to forget"
                className={`${input} min-w-[200px] flex-1`}
              />
              <button type="submit" className={btnInk}>
                Save tip
              </button>
            </div>
          </form>
        </section>
      </div>
    </>
  );
}

export default function EssentialsPage() {
  return (
    <TripShell section="essentials" subtitle="What to know before and during your trip.">
      {(data) => <Essentials {...data} />}
    </TripShell>
  );
}

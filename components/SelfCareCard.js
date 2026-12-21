"use client";

import { useEffect, useState } from "react";
import { cachedJson, TTL } from "@/lib/apiCache";

// Straight-line distance in meters.
function between(a, b) {
  const R = 6371000;
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
const away = (m, imperial) =>
  imperial ? `${(m / 1609.34).toFixed(m < 1609 ? 1 : 0)} mi away` : m < 1000 ? `${Math.round(m / 50) * 50} m away` : `${(m / 1000).toFixed(1)} km away`;

// "Self-care nearby": spas, massage and wellness places in the city, closest
// to the day's starting point first. Add one to the day (editors only).
export default function SelfCareCard({ city, placeId, start = null, planned = [], onAdd = null, imperial = false }) {
  const [places, setPlaces] = useState(null);

  useEffect(() => {
    if (!city) return;
    let cancelled = false;
    const q = new URLSearchParams({ city, interests: "spa", base: "0" }); // base=0: only the spa search
    if (placeId) q.set("placeId", placeId);
    cachedJson(`/api/recommendations?${q}`, { ttl: TTL.long })
      .then((d) => !cancelled && setPlaces(d.places ?? []))
      .catch(() => !cancelled && setPlaces([]));
    return () => {
      cancelled = true;
    };
  }, [city, placeId]);

  const here = start?.location;
  const list = (places ?? [])
    .filter((p) => p.category === "Leisure" || /spa|massage|wellness|sauna|bath|salon|barber/i.test(`${p.name} ${p.types?.join(" ") ?? ""}`))
    .map((p) => ({ ...p, meters: here && p.location ? between(here, p.location) : null }))
    .sort((a, b) => (a.meters ?? Infinity) - (b.meters ?? Infinity) || (b.rating ?? 0) - (a.rating ?? 0))
    .slice(0, 3);

  if (places && !list.length) return null;

  return (
    <div className="rounded-md border border-line bg-surface p-[22px]">
      <h2 className="mb-1.5 text-lg font-bold">Self-care nearby</h2>
      <p className="mb-3 text-sm text-ink-muted">Spas, massage and wellness{here ? `, closest to ${start.name ?? "where you're staying"} first` : ` in ${city}`}.</p>
      {places === null ? (
        <p className="text-sm text-ink-muted">Looking…</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {list.map((p) => {
            const added = planned.includes(p.id);
            return (
              <li key={p.id} className="flex items-center justify-between gap-2.5">
                <div className="min-w-0">
                  <a href={p.mapsUrl} target="_blank" rel="noopener noreferrer" className="block truncate font-bold text-ink hover:text-link">
                    {p.name}
                  </a>
                  <span className="text-sm text-ink-muted">
                    {[p.rating ? `${p.rating.toFixed(1)} stars` : null, p.meters != null ? away(p.meters, imperial) : null].filter(Boolean).join(", ")}
                  </span>
                </div>
                {onAdd && (
                  <button
                    type="button"
                    disabled={added}
                    onClick={() => onAdd(p)}
                    className={`min-h-11 shrink-0 rounded-full px-4 text-sm font-bold ${added ? "bg-booked-tint text-lagoon-deep" : "border border-link text-link hover:bg-lagoon-tint"}`}
                  >
                    {added ? "Added" : "Add"}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

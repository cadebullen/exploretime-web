"use client";

import { useEffect, useState } from "react";
import { cachedJson, TTL } from "@/lib/apiCache";

const MODES = [
  ["WALK", "Walking", "walking"],
  ["TRANSIT", "Public transit", "transit"],
  ["DRIVE", "Taxi, rideshare or car", "driving"],
];

const mins = (sec) => {
  const m = Math.round(sec / 60);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  return `${h} hr${m % 60 ? ` ${m % 60} min` : ""}`;
};
const km = (m) => (m >= 1000 ? `${(m / 1000).toFixed(m >= 10000 ? 0 : 1)} km` : `${m} m`);
const mi = (m) => `${(m / 1609.34).toFixed(1)} mi`;

// Google Maps directions through the day's stops by one mode.
function mapsUrl(points, travelmode) {
  const p = (x) => `${x.lat},${x.lng}`;
  const q = new URLSearchParams({ api: "1", origin: p(points[0]), destination: p(points[points.length - 1]), travelmode });
  if (points.length > 2) q.set("waypoints", points.slice(1, -1).slice(0, 9).map(p).join("|"));
  return `https://www.google.com/maps/dir/?${q}`;
}

// "Getting around today": total time to go from the starting point through
// every stop by walking, transit and car (Google Routes), with a link to
// each in Google Maps. No prices: we don't have real fares.
export default function GettingAroundCard({ start = null, stops = [], imperial = false }) {
  const points = [start?.location, ...stops.map((s) => s.location)].filter((p) => p && Number.isFinite(p.lat) && Number.isFinite(p.lng));
  const key = points.map((p) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`).join(";");
  const [state, setState] = useState({ key: null, totals: {} });
  const totals = state.key === key ? state.totals : {}; // mode -> { sec, meters } | null
  const setTotals = (fn) => setState((s) => ({ key, totals: fn(s.key === key ? s.totals : {}) }));

  useEffect(() => {
    if (points.length < 2) return;
    let cancelled = false;
    MODES.forEach(([mode]) => {
      const body = JSON.stringify({ stops: points, mode });
      cachedJson("/api/route", { method: "POST", body, ttl: TTL.long })
        .then((d) => {
          if (cancelled) return;
          const legs = d.legs ?? [];
          const ok = legs.length === points.length - 1 && legs.every((l) => l && l.mode === mode);
          setTotals((t) => ({
            ...t,
            [mode]: ok ? { sec: legs.reduce((n, l) => n + l.durationSec, 0), meters: legs.reduce((n, l) => n + l.distanceMeters, 0) } : null,
          }));
        })
        .catch(() => !cancelled && setTotals((t) => ({ ...t, [mode]: null })));
    });
    return () => {
      cancelled = true;
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const first = start?.name ?? stops[0]?.name;
  const last = stops[stops.length - 1]?.name;
  const distance = totals.WALK?.meters ?? totals.DRIVE?.meters;

  return (
    <div className="rounded-md border border-line bg-surface p-[22px]">
      <h2 className="mb-1.5 text-lg font-bold">Getting around today</h2>
      {points.length < 2 ? (
        <p className="text-sm text-ink-muted">Add a starting point and a stop or two to compare walking, transit and driving.</p>
      ) : (
        <>
          <p className="mb-3 text-sm text-ink-muted">
            {first} to {last}
            {distance ? `, about ${imperial ? mi(distance) : km(distance)} in all` : ""}
          </p>
          <ul>
            {MODES.map(([mode, label, travelmode], i) => {
              const t = totals[mode];
              return (
                <li key={mode} className={`flex items-center justify-between gap-3 py-2.5 ${i < MODES.length - 1 ? "border-b border-line" : ""}`}>
                  <span>{label}</span>
                  <span className="flex items-center gap-3">
                    <strong className="text-right">{t === undefined ? "…" : t ? mins(t.sec) : "No route"}</strong>
                    <a href={mapsUrl(points, travelmode)} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold text-link">
                      Map
                    </a>
                  </span>
                </li>
              );
            })}
          </ul>
          <p className="mt-2 text-xs text-ink-muted">Total travel time between stops, not counting time at each one.</p>
        </>
      )}
    </div>
  );
}

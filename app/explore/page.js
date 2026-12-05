"use client";

import { cachedJson, TTL } from "@/lib/apiCache";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { PlaceholderTag } from "@/components/Placeholder";
import { getTrips, dayPath } from "@/lib/storage";
import { loadGoogleMaps, MAPS_KEY, MAP_ID } from "@/lib/googleMaps";
import { useTheme } from "@/lib/useTheme";
import { allStops } from "@/lib/tripPlan";
import { btnPrimary, input } from "@/lib/ui";

const short = (iso) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });

function pin(text, selected) {
  const el = document.createElement("div");
  el.textContent = text;
  el.style.cssText = [
    `background:${selected ? "#F0B429" : "#132238"}`,
    `color:${selected ? "#132238" : "#F1F4F2"}`,
    "border:2px solid #F1F4F2",
    "border-radius:999px",
    "padding:6px 12px",
    "font:700 14px var(--font-figtree), system-ui, sans-serif",
    "box-shadow:0 2px 8px rgba(19,34,56,.35)",
    "cursor:pointer",
    "white-space:nowrap",
  ].join(";");
  return el;
}

// The design's "Explore map": your trips on a world map with a list beside
// it. Trips from people you follow need the community backend.
export default function ExplorePage() {
  const theme = useTheme();
  const [trips, setTrips] = useState([]);
  const [coords, setCoords] = useState({}); // placeId -> { lat, lng }
  const [selected, setSelected] = useState(null);
  const [filter, setFilter] = useState("");
  const [error, setError] = useState(MAPS_KEY ? null : "Add NEXT_PUBLIC_MAPS_KEY to .env.local to see the map.");
  const boxRef = useRef(null);
  const mapRef = useRef(null);
  const markersRef = useRef([]);

  useEffect(() => {
    const list = getTrips();
    setTrips(list);
    const ids = [...new Set(list.map((t) => t.placeId).filter(Boolean))];
    if (ids.length) {
      cachedJson(`/api/place-locations?ids=${ids.map(encodeURIComponent).join(",")}`, { ttl: TTL.day })
        .then((d) => setCoords(d.locations ?? {}))
        .catch(() => {});
    }
  }, []);

  // The map; remade when the theme changes (Google Maps reads it once).
  useEffect(() => {
    if (!MAPS_KEY || !boxRef.current) return;
    let cancelled = false;
    loadGoogleMaps()
      .then((maps) => {
        if (cancelled) return;
        mapRef.current = new maps.Map(boxRef.current, {
          center: { lat: 25, lng: 0 },
          zoom: 2,
          mapId: MAP_ID,
          colorScheme: theme === "dark" ? maps.ColorScheme?.DARK ?? "DARK" : maps.ColorScheme?.LIGHT ?? "LIGHT",
          disableDefaultUI: true,
          zoomControl: true,
          clickableIcons: false,
        });
        setCoords((c) => ({ ...c }));
      })
      .catch((e) => setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [theme]);

  // Markers
  useEffect(() => {
    const map = mapRef.current;
    const maps = window.google?.maps;
    if (!map || !maps?.marker) return;
    markersRef.current.forEach((m) => (m.map = null));
    const located = trips.filter((t) => coords[t.placeId]);
    markersRef.current = located.map((t) => {
      const m = new maps.marker.AdvancedMarkerElement({
        map,
        position: coords[t.placeId],
        title: t.destination,
        content: pin(t.destination.split(",")[0], selected === t.id),
        zIndex: selected === t.id ? 100 : 1,
        gmpClickable: true,
      });
      m.addEventListener("gmp-click", () => setSelected(t.id));
      return m;
    });
    if (located.length && !selected) {
      const b = new maps.LatLngBounds();
      located.forEach((t) => b.extend(coords[t.placeId]));
      if (located.length === 1) {
        map.setCenter(coords[located[0].placeId]);
        map.setZoom(5);
      } else map.fitBounds(b, 80);
    }
  }, [trips, coords, selected]);

  const shown = trips.filter((t) => t.destination.toLowerCase().includes(filter.trim().toLowerCase()));
  const sel = trips.find((t) => t.id === selected);
  const selStops = sel ? allStops(sel).length : 0;

  const showAll = () => {
    setSelected(null);
    setCoords((c) => ({ ...c }));
  };

  return (
    <div className="flex min-h-screen flex-col bg-paper font-sans text-ink">
      <Navbar />
      <main className="mx-auto flex w-full max-w-[1440px] flex-1 flex-wrap items-stretch gap-0">
        <aside aria-label="Map filters" className="flex-[1_1_320px] space-y-6 border-b border-line bg-surface px-4 py-8 sm:px-8 lg:border-b-0 lg:border-r">
          <h1 className="font-display text-[clamp(40px,5vw,48px)] font-extrabold leading-none">Explore the world</h1>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="place" className="text-sm font-semibold">Find one of your trips</label>
            <input id="place" type="search" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="City or country" className={input} />
          </div>
          <fieldset>
            <legend className="text-sm font-semibold">Show trips from</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              <span className="inline-flex min-h-11 items-center rounded-full bg-ink-surface px-4 font-semibold text-[#F1F4F2]">You</span>
              <span className="inline-flex min-h-11 items-center rounded-full border border-line px-4 font-semibold text-ink-muted">People you follow</span>
            </div>
            <PlaceholderTag className="mt-2">Following needs Community, coming later</PlaceholderTag>
          </fieldset>
          <section>
            <h2 className="text-lg font-bold">Your trips</h2>
            {shown.length ? (
              <ul className="mt-2">
                {shown.map((t) => (
                  <li key={t.id} className={`flex items-center justify-between gap-3 border-b border-line py-3 ${selected === t.id ? "bg-lagoon-tint" : ""}`}>
                    <button type="button" onClick={() => setSelected(t.id)} className="min-w-0 text-left">
                      <strong className="block truncate">{t.destination.split(",")[0]}</strong>
                      <span className="text-sm text-ink-muted">
                        {short(t.startDate)} to {short(t.endDate)}
                        {t.placeId && !coords[t.placeId] ? ", locating…" : ""}
                      </span>
                    </button>
                    <Link href={dayPath(t, 1)} className="font-semibold text-link">Open</Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-ink-muted">
                {trips.length ? "No trips match." : "No trips yet."}{" "}
                <Link href="/onboarding" className="font-semibold text-link">Add a trip</Link>
              </p>
            )}
          </section>
        </aside>

        <section aria-label="World map" className="relative min-h-[420px] flex-[999_1_600px] sm:min-h-[560px] bg-[var(--lagoon-tint)]">
          {error ? (
            <p className="flex h-full items-center justify-center p-8 text-center text-ink-muted">{error}</p>
          ) : (
            <div ref={boxRef} className="absolute inset-0" />
          )}
          {!error && (
            <button type="button" onClick={showAll} className="absolute left-4 top-4 min-h-11 rounded-full bg-surface px-4 font-semibold shadow-pop">
              Show all my trips
            </button>
          )}
          {sel && (
            <div className="absolute bottom-4 left-4 right-4 max-w-[420px] rounded-md bg-surface p-5 shadow-pop">
              <p className="text-sm text-ink-muted">
                Your trip, {short(sel.startDate)} to {short(sel.endDate)}
              </p>
              <h2 className="font-display text-[clamp(32px,4.5vw,40px)] font-black uppercase leading-none">{sel.destination.split(",")[0]}</h2>
              <p className="mt-1 text-ink-muted">
                {selStops} stop{selStops === 1 ? "" : "s"} planned.
              </p>
              <div className="mt-3 flex gap-2.5">
                <Link href={dayPath(sel, 1)} className={btnPrimary}>Open plan</Link>
                <button type="button" onClick={() => setSelected(null)} className="font-semibold text-link underline">
                  Close
                </button>
              </div>
            </div>
          )}
        </section>
      </main>
      <Footer />
    </div>
  );
}

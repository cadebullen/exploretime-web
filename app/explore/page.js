"use client";

import { useStored } from "@/lib/useClient";
import { cachedJson, TTL } from "@/lib/apiCache";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import Navbar from "@/components/Navbar";
import { useAuth } from "@/components/AuthProvider";
import { getProfilesByIds, displayName } from "@/lib/social";
import { getTrips, dayPath } from "@/lib/storage";
import { loadGoogleMaps, MAPS_KEY, MAP_ID } from "@/lib/googleMaps";
import { useTheme } from "@/lib/useTheme";
import { useCityPhotos, useCityPhoto } from "@/lib/useCityPhoto";
import { allStops } from "@/lib/tripPlan";
import { btnPrimary, input } from "@/lib/ui";

const DAY = 86400000;
const short = (iso) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
const cityOf = (t) => t.destination.split(",")[0].trim();
const countryOf = (t) => t.destination.split(",").slice(-1)[0].trim();
const lengthOf = (t) => Math.round((new Date(t.endDate) - new Date(t.startDate)) / DAY) + 1;

// Upcoming, happening now, or past, with a short label.
function statusOf(t, now = Date.now()) {
  const start = new Date(t.startDate).setHours(0, 0, 0, 0);
  const end = new Date(t.endDate).setHours(23, 59, 59, 999);
  if (now > end) return { kind: "past", label: "Past" };
  if (now >= start) return { kind: "now", label: "Happening now" };
  const days = Math.ceil((start - now) / DAY);
  return { kind: "upcoming", label: days === 1 ? "Tomorrow" : `In ${days} days` };
}

const RING = { upcoming: "#132238", now: "#0B6E6E", past: "#8E3B55", friend: "#0B6E6E" };

// A map pin: a round photo of the city with a name tag under it. Colors:
// ink for upcoming, lagoon for now and for people you follow, berry for past.
function makePin({ city, photo, kind, count }) {
  const el = document.createElement("div");
  el.style.cssText = "display:flex;flex-direction:column;align-items:center;gap:4px;cursor:pointer;transition:transform .15s ease;transform-origin:50% 100%";
  const face = document.createElement("div");
  face.dataset.face = "1";
  face.style.cssText = [
    "position:relative;width:46px;height:46px;border-radius:999px",
    `border:3px solid ${RING[kind]}`,
    "box-shadow:0 3px 10px rgba(19,34,56,.4)",
    `background:${photo ? `#132238 url("${photo}") center/cover` : RING[kind]}`,
    "color:#F1F4F2;display:flex;align-items:center;justify-content:center",
    "font:900 18px var(--font-display), system-ui, sans-serif",
  ].join(";");
  if (!photo) face.textContent = city.slice(0, 1).toUpperCase();
  if (count > 1) {
    const b = document.createElement("span");
    b.textContent = String(count);
    b.style.cssText = "position:absolute;top:-6px;right:-8px;min-width:20px;height:20px;padding:0 5px;border-radius:999px;background:#F0B429;color:#132238;font:800 12px/20px var(--font-figtree),system-ui,sans-serif;text-align:center;border:2px solid #F1F4F2";
    face.append(b);
  }
  const tag = document.createElement("div");
  tag.dataset.tag = "1";
  tag.textContent = city;
  tag.style.cssText = `background:${RING[kind]};color:#F1F4F2;border-radius:999px;padding:3px 10px;font:700 13px var(--font-figtree),system-ui,sans-serif;white-space:nowrap;box-shadow:0 2px 6px rgba(19,34,56,.35)`;
  el.append(face, tag);
  return el;
}

function Thumb({ photo, trip, kind }) {
  const [ok, setOk] = useState(true);
  return (
    <span className="relative flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-md font-display text-xl font-black text-[#F1F4F2]" style={{ background: RING[kind] }}>
      {photo && ok ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={photo} alt="" loading="lazy" onError={() => setOk(false)} className="h-full w-full object-cover" />
      ) : (
        cityOf(trip).slice(0, 1).toUpperCase()
      )}
    </span>
  );
}

function SelectedCard({ trip, onClose }) {
  const photo = useCityPhoto(trip.placeId, 640);
  const [ok, setOk] = useState(true);
  const status = statusOf(trip);
  const days = lengthOf(trip);
  const stops = trip.cloudId ? 0 : allStops(trip).length;
  return (
    <div className="et-rise absolute bottom-4 left-4 right-4 max-w-[400px] overflow-hidden rounded-md bg-surface shadow-pop">
      <div className="relative h-[150px] bg-lagoon">
        {photo && ok && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photo} alt="" onError={() => setOk(false)} className="h-full w-full object-cover" />
        )}
        <span aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-[rgba(19,34,56,.85)] via-[rgba(19,34,56,.2)] to-transparent" />
        <h2 className="absolute bottom-3 left-5 right-5 font-display text-[clamp(32px,4.5vw,42px)] font-black uppercase leading-none text-[#F1F4F2]">
          {cityOf(trip)}
        </h2>
        <button type="button" onClick={onClose} aria-label="Close" className="absolute right-3 top-3 flex h-11 w-11 items-center justify-center rounded-full bg-[rgba(19,34,56,.6)] text-[#F1F4F2] hover:bg-[rgba(19,34,56,.85)]">
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
        </button>
      </div>
      <div className="p-5">
        <p className="text-ink-muted">
          {trip.cloudId ? `${displayName(trip.friend)}'s trip` : countryOf(trip)}, {short(trip.startDate)} to {short(trip.endDate)}
        </p>
        <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
          {[
            [days, days === 1 ? "day" : "days"],
            ...(trip.cloudId ? [] : [[stops, stops === 1 ? "stop planned" : "stops planned"]]),
            [status.kind === "upcoming" ? status.label.replace("In ", "") : status.kind === "now" ? "Now" : "Done", status.kind === "upcoming" ? "to go" : status.kind === "now" ? "you're there" : "past trip"],
          ].map(([v, l]) => (
            <div key={l} className="rounded-md bg-paper px-2 py-2.5">
              <dt className="sr-only">{l}</dt>
              <dd className="font-display text-2xl font-black leading-none">{v}</dd>
              <dd className="mt-1 text-xs text-ink-muted">{l}</dd>
            </div>
          ))}
        </dl>
        <Link href={trip.cloudId ? `/community/trip/${trip.cloudId}` : dayPath(trip, 1)} className={`${btnPrimary} mt-4 w-full`}>
          {trip.cloudId ? "See the trip" : "Open plan"}
        </Link>
      </div>
    </div>
  );
}

const FILTERS = [
  ["upcoming", "Upcoming"],
  ["past", "Past"],
  ["friends", "People you follow"],
];

// Explore map: your trips as photo pins on a world map, joined by a dotted
// line in the order you take them, with a list beside it. Signed in, trips
// shared by people you follow show too.
export default function ExplorePage() {
  const theme = useTheme();
  const { supabase, user } = useAuth();
  const [trips] = useStored(() => getTrips().sort((a, b) => new Date(a.startDate) - new Date(b.startDate)), [], []);
  const [friends, setFriends] = useState([]);
  const [show, setShow] = useState({ upcoming: true, past: true, friends: true });
  const [route, setRoute] = useState(true);
  const [coords, setCoords] = useState({}); // placeId -> { lat, lng }
  const [selected, setSelected] = useState(null);
  const [hovered, setHovered] = useState(null);
  const [filter, setFilter] = useState("");
  const [mapReady, setMapReady] = useState(0);
  const [error, setError] = useState(MAPS_KEY ? null : "Add NEXT_PUBLIC_MAPS_KEY to .env.local to see the map.");
  const boxRef = useRef(null);
  const mapRef = useRef(null);
  const pinsRef = useRef(new Map()); // placeId -> { marker, el, ids }
  const lineRef = useRef(null);
  const fittedRef = useRef("");

  const locate = (ids) => {
    const list = [...new Set(ids.filter(Boolean))].slice(0, 50);
    if (!list.length) return;
    cachedJson(`/api/place-locations?ids=${list.map(encodeURIComponent).join(",")}`, { ttl: TTL.day })
      .then((d) => setCoords((c) => ({ ...c, ...(d.locations ?? {}) })))
      .catch(() => {});
  };

  useEffect(() => {
    locate(trips.map((t) => t.placeId));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trips]);

  // Trips shared by people you follow (row-level security decides which).
  useEffect(() => {
    if (!supabase || !user) return;
    (async () => {
      const { data: follows } = await supabase.from("follows").select("followee_id").eq("follower_id", user.id);
      const ids = (follows ?? []).map((f) => f.followee_id);
      if (!ids.length) return setFriends([]);
      const { data: rows } = await supabase
        .from("trips")
        .select("id, owner_id, destination, place_id, start_date, end_date")
        .in("owner_id", ids)
        .neq("visibility", "private")
        .order("start_date", { ascending: false })
        .limit(200);
      const people = await getProfilesByIds(supabase, (rows ?? []).map((r) => r.owner_id));
      const list = (rows ?? []).map((r) => ({
        id: `f:${r.id}`,
        cloudId: r.id,
        friend: people[r.owner_id] ?? null,
        destination: r.destination,
        placeId: r.place_id,
        startDate: `${r.start_date}T12:00:00`,
        endDate: `${r.end_date}T12:00:00`,
      }));
      setFriends(list);
      locate(list.map((t) => t.placeId));
    })().catch(() => setFriends([]));
  }, [supabase, user]);

  const kindOf = (t) => (t.cloudId ? "friend" : statusOf(t).kind);
  const { mine, theirs, onMap } = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const matches = (t) => !q || t.destination.toLowerCase().includes(q);
    const mine = trips.filter(matches).filter((t) => (statusOf(t).kind === "past" ? show.past : show.upcoming));
    const theirs = user && show.friends ? friends.filter(matches) : [];
    return { mine, theirs, onMap: [...mine, ...theirs] };
  }, [trips, friends, filter, show, user]);
  const photos = useCityPhotos([...trips, ...friends].map((t) => t.placeId), 160);

  // Totals for the header.
  const stats = useMemo(() => {
    const past = trips.filter((t) => statusOf(t).kind !== "upcoming");
    return {
      trips: trips.length,
      countries: new Set(trips.map(countryOf)).size,
      days: past.reduce((n, t) => n + lengthOf(t), 0),
    };
  }, [trips]);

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
          minZoom: 2,
          mapId: MAP_ID,
          colorScheme: theme === "dark" ? maps.ColorScheme?.DARK ?? "DARK" : maps.ColorScheme?.LIGHT ?? "LIGHT",
          disableDefaultUI: true,
          zoomControl: true,
          clickableIcons: false,
        });
        pinsRef.current = new Map();
        lineRef.current = null;
        fittedRef.current = "";
        setMapReady((n) => n + 1);
      })
      .catch((e) => setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [theme]);

  // One pin per place; a place you've been to more than once gets a count.
  const places = useMemo(() => {
    const byPlace = new Map();
    onMap.forEach((t) => {
      if (!coords[t.placeId]) return;
      const g = byPlace.get(t.placeId) ?? { placeId: t.placeId, trips: [] };
      g.trips.push(t);
      byPlace.set(t.placeId, g);
    });
    return [...byPlace.values()];
  }, [onMap, coords]);

  useEffect(() => {
    const map = mapRef.current;
    const maps = window.google?.maps;
    if (!map || !maps?.marker) return;
    pinsRef.current.forEach((p) => (p.marker.map = null));
    pinsRef.current = new Map();
    places.forEach((g) => {
      // The pin opens the next upcoming trip there, or the latest one.
      const lead = g.trips.find((t) => statusOf(t).kind !== "past") ?? g.trips[g.trips.length - 1];
      const el = makePin({ city: cityOf(lead), photo: photos[g.placeId], kind: kindOf(lead), count: g.trips.length });
      const marker = new maps.marker.AdvancedMarkerElement({ map, position: coords[g.placeId], title: lead.destination, content: el, gmpClickable: true });
      marker.addEventListener("gmp-click", () => setSelected(lead.id));
      el.addEventListener("mouseenter", () => setHovered(lead.id));
      el.addEventListener("mouseleave", () => setHovered(null));
      pinsRef.current.set(g.placeId, { marker, el, ids: g.trips.map((t) => t.id) });
    });

    // Fit everything in view when the set of places changes (not on hover,
    // selection or a photo arriving).
    const key = places.map((g) => g.placeId).sort().join(",");
    if (key && key !== fittedRef.current) {
      fittedRef.current = key;
      if (places.length === 1) {
        map.setCenter(coords[places[0].placeId]);
        map.setZoom(5);
      } else {
        const b = new maps.LatLngBounds();
        places.forEach((g) => b.extend(coords[g.placeId]));
        map.fitBounds(b, 90);
      }
    }
  }, [places, photos, coords, mapReady]); // eslint-disable-line react-hooks/exhaustive-deps

  // Highlight the selected or hovered pin without rebuilding the markers.
  useEffect(() => {
    pinsRef.current.forEach(({ marker, el, ids }) => {
      const on = ids.includes(selected);
      const hot = on || ids.includes(hovered);
      el.style.transform = hot ? "scale(1.18)" : "";
      el.querySelector("[data-face]").style.borderColor = on ? "#F0B429" : "";
      marker.zIndex = on ? 1000 : hot ? 500 : 1;
    });
  }, [selected, hovered, places, photos]);

  // Dotted line through your own trips in date order.
  useEffect(() => {
    const map = mapRef.current;
    const maps = window.google?.maps;
    if (lineRef.current) lineRef.current.setMap(null);
    lineRef.current = null;
    if (!map || !maps || !route) return;
    const path = mine.map((t) => coords[t.placeId]).filter(Boolean).filter((p, i, a) => i === 0 || p.lat !== a[i - 1].lat || p.lng !== a[i - 1].lng);
    if (path.length < 2) return;
    lineRef.current = new maps.Polyline({
      map,
      path,
      geodesic: true,
      strokeOpacity: 0,
      icons: [{ icon: { path: "M 0,-1 0,1", strokeOpacity: 0.9, strokeColor: theme === "dark" ? "#F0B429" : "#0B6E6E", strokeWeight: 3, scale: 2 }, offset: "0", repeat: "12px" }],
    });
  }, [mine, coords, route, mapReady, theme]); // eslint-disable-line react-hooks/exhaustive-deps

  // Fly to a trip when it's picked from the list or a pin.
  useEffect(() => {
    const map = mapRef.current;
    const t = [...trips, ...friends].find((x) => x.id === selected);
    if (!map || !t || !coords[t.placeId]) return;
    map.panTo(coords[t.placeId]);
    if ((map.getZoom() ?? 2) < 5) setTimeout(() => map.setZoom(5), 350);
  }, [selected]); // eslint-disable-line react-hooks/exhaustive-deps

  const showAll = () => {
    setSelected(null);
    fittedRef.current = "";
    setMapReady((n) => n + 1);
  };

  const sel = [...trips, ...friends].find((t) => t.id === selected);
  const upcoming = mine.filter((t) => statusOf(t).kind !== "past");
  const past = mine.filter((t) => statusOf(t).kind === "past").reverse();

  const row = (t) => {
    const status = statusOf(t);
    const on = selected === t.id;
    return (
      <li key={t.id}>
        <button
          type="button"
          onClick={() => setSelected(t.id)}
          onMouseEnter={() => setHovered(t.id)}
          onMouseLeave={() => setHovered(null)}
          aria-current={on ? "true" : undefined}
          className={`flex w-full items-center gap-3 rounded-md p-2 text-left hover:bg-paper ${on ? "bg-lagoon-tint hover:bg-lagoon-tint" : ""}`}
        >
          <Thumb photo={photos[t.placeId]} trip={t} kind={kindOf(t)} />
          <span className="min-w-0 flex-1">
            <strong className="block truncate text-[17px]">{cityOf(t)}</strong>
            <span className="block truncate text-sm text-ink-muted">
              {t.cloudId ? `${displayName(t.friend)}, ` : ""}
              {short(t.startDate)} to {short(t.endDate)}
              {t.placeId && !coords[t.placeId] ? ", finding on map…" : ""}
            </span>
          </span>
          {!t.cloudId && (
            <span
              className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${
                status.kind === "now" ? "bg-lagoon text-[#F1F4F2]" : status.kind === "upcoming" ? "bg-marigold-tint text-marigold-ink" : "bg-paper text-ink-muted"
              }`}
            >
              {status.label}
            </span>
          )}
        </button>
      </li>
    );
  };

  return (
    <div className="flex min-h-screen flex-col bg-paper font-sans text-ink lg:h-screen lg:overflow-hidden">
      <Navbar />
      <main className="flex min-h-0 w-full flex-1 flex-col lg:flex-row">
        <aside aria-label="Your trips" className="flex flex-col border-b border-line bg-surface lg:w-[420px] lg:shrink-0 lg:border-b-0 lg:border-r">
          <div className="space-y-5 border-b border-line px-4 pb-5 pt-7 sm:px-6">
            <h1 className="font-display text-[clamp(38px,4.5vw,46px)] font-extrabold leading-none">Explore the world</h1>
            {stats.trips > 0 && (
              <dl className="grid grid-cols-3 gap-2">
                {[
                  [stats.trips, stats.trips === 1 ? "trip" : "trips"],
                  [stats.countries, stats.countries === 1 ? "country" : "countries"],
                  [stats.days, stats.days === 1 ? "day away" : "days away"],
                ].map(([v, l]) => (
                  <div key={l} className="rounded-md bg-paper px-3 py-2.5">
                    <dt className="sr-only">{l}</dt>
                    <dd className="font-display text-[28px] font-black leading-none">{v}</dd>
                    <dd className="mt-1 text-xs text-ink-muted">{l}</dd>
                  </div>
                ))}
              </dl>
            )}
            <div className="flex flex-col gap-1.5">
              <label htmlFor="place" className="sr-only">Find a trip</label>
              <input id="place" type="search" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Find a trip by city or country" className={input} />
            </div>
            <div role="group" aria-label="Show" className="flex flex-wrap gap-2">
              {FILTERS.filter(([k]) => k !== "friends" || user).map(([k, l]) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={show[k]}
                  onClick={() => setShow({ ...show, [k]: !show[k] })}
                  className={`min-h-11 rounded-full border px-4 font-semibold ${show[k] ? "border-ink-surface bg-ink-surface text-[#F1F4F2]" : "border-line bg-surface"}`}
                >
                  {l}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 space-y-6 overflow-y-auto px-2 py-5 sm:px-4">
            {upcoming.length > 0 && (
              <section aria-labelledby="up-h">
                <h2 id="up-h" className="px-2 text-sm font-bold text-ink-muted">Coming up</h2>
                <ul className="mt-1">{upcoming.map(row)}</ul>
              </section>
            )}
            {past.length > 0 && (
              <section aria-labelledby="past-h">
                <h2 id="past-h" className="px-2 text-sm font-bold text-ink-muted">Where you&apos;ve been</h2>
                <ul className="mt-1">{past.map(row)}</ul>
              </section>
            )}
            {!mine.length && (
              <p className="px-2 text-ink-muted">
                {trips.length ? "No trips match." : "No trips yet."}{" "}
                <Link href="/trips/new" className="font-semibold text-link">Add a trip</Link>
              </p>
            )}
            {user && show.friends && (
              <section aria-labelledby="fr-h">
                <h2 id="fr-h" className="px-2 text-sm font-bold text-ink-muted">From people you follow</h2>
                {theirs.length ? (
                  <ul className="mt-1">{theirs.map(row)}</ul>
                ) : (
                  <p className="mt-1 px-2 text-ink-muted">
                    {friends.length ? "No trips match." : "Nobody you follow has shared a trip yet."}{" "}
                    <Link href="/community" className="font-semibold text-link">Find people in Community</Link>
                  </p>
                )}
              </section>
            )}
            {!user && (
              <p className="px-2 text-sm text-ink-muted">
                <Link href="/login?next=/explore" className="font-semibold text-link">Log in</Link> to see trips from people you follow.
              </p>
            )}
          </div>
        </aside>

        <section aria-label="World map" className="relative min-h-[480px] flex-1 bg-lagoon-tint sm:min-h-[600px] lg:min-h-0">
          {error ? (
            <p className="flex h-full items-center justify-center p-8 text-center text-ink-muted">{error}</p>
          ) : (
            <div ref={boxRef} className="absolute inset-0" />
          )}
          {!error && (
            <div className="absolute left-4 right-4 top-4 flex flex-wrap items-center gap-2">
              <button type="button" onClick={showAll} className="min-h-11 rounded-full bg-surface px-4 font-semibold shadow-pop">
                Show all trips
              </button>
              <button type="button" aria-pressed={route} onClick={() => setRoute(!route)} className={`min-h-11 rounded-full px-4 font-semibold shadow-pop ${route ? "bg-ink-surface text-[#F1F4F2]" : "bg-surface"}`}>
                {route ? "Hide the route" : "Show the route"}
              </button>
              <ul aria-label="Pin colors" className="ml-auto hidden items-center gap-3 rounded-full bg-surface px-4 py-2.5 text-sm shadow-pop md:flex">
                {[
                  ["upcoming", "Coming up"],
                  ["now", user ? "Now, or people you follow" : "Happening now"],
                  ["past", "Past"],
                ].map(([k, l]) => (
                  <li key={k} className="flex items-center gap-1.5">
                    <span className="h-3 w-3 rounded-full" style={{ background: RING[k] }} />
                    {l}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {sel && <SelectedCard key={sel.id} trip={sel} onClose={() => setSelected(null)} />}
        </section>
      </main>
    </div>
  );
}

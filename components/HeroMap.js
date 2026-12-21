"use client";

import { useEffect, useRef, useState } from "react";
import { loadGoogleMaps, MAPS_KEY, MAP_ID } from "@/lib/googleMaps";

function dot(label) {
  const el = document.createElement("div");
  el.style.cssText = "display:flex;align-items:center;gap:6px;font:600 12px var(--font-figtree),system-ui,sans-serif;color:#F1F4F2;white-space:nowrap;text-shadow:0 1px 3px rgba(19,34,56,.8)";
  const d = document.createElement("span");
  d.style.cssText = "width:10px;height:10px;border-radius:999px;background:#F0B429;box-shadow:0 0 0 4px rgba(240,180,41,.3)";
  el.append(d, document.createTextNode(label));
  return el;
}

function target() {
  const el = document.createElement("div");
  el.style.cssText = "width:22px;height:22px;border-radius:999px;background:#F0B429;border:3px solid #F1F4F2;box-shadow:0 0 0 10px rgba(240,180,41,.35),0 4px 14px rgba(19,34,56,.5)";
  return el;
}

// A dark world map behind the add-a-trip hero. It can't be dragged; it shows
// where travelers have shared trips (pins: [{ id, lat, lng, label }]) and
// flies to `focus` ({ lat, lng }) when a destination is picked. Renders
// nothing without a Maps key.
export default function HeroMap({ pins = [], focus = null, className = "" }) {
  const box = useRef(null);
  const map = useRef(null);
  const markers = useRef([]);
  const focusMarker = useRef(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!MAPS_KEY || !box.current) return;
    let cancelled = false;
    // The map is decoration: load it after the page is ready to use, so it
    // doesn't compete with the form and the photo.
    const idle = window.requestIdleCallback ?? ((fn) => setTimeout(fn, 1200));
    const cancelIdle = window.cancelIdleCallback ?? clearTimeout;
    const handle = idle(() => {
    loadGoogleMaps()
      .then((maps) => {
        if (cancelled) return;
        map.current = new maps.Map(box.current, {
          center: { lat: 28, lng: 10 },
          zoom: 2,
          mapId: MAP_ID,
          colorScheme: maps.ColorScheme?.DARK ?? "DARK",
          disableDefaultUI: true,
          gestureHandling: "none",
          keyboardShortcuts: false,
          clickableIcons: false,
        });
        setReady(true);
      })
      .catch(() => {});
    });
    return () => {
      cancelled = true;
      cancelIdle(handle);
    };
  }, []);

  useEffect(() => {
    const maps = window.google?.maps;
    if (!ready || !maps?.marker) return;
    markers.current.forEach((m) => (m.map = null));
    markers.current = pins.slice(0, 40).map(
      (p) => new maps.marker.AdvancedMarkerElement({ map: map.current, position: { lat: p.lat, lng: p.lng }, content: dot(p.label) }),
    );
  }, [ready, pins]);

  // Fly: zoom out a little, pan, then zoom in step by step.
  useEffect(() => {
    const maps = window.google?.maps;
    const m = map.current;
    if (!ready || !m) return;
    if (focusMarker.current) focusMarker.current.map = null;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const timers = [];
    if (!focus) {
      m.panTo({ lat: 28, lng: 10 });
      m.setZoom(2);
      return;
    }
    if (maps?.marker) focusMarker.current = new maps.marker.AdvancedMarkerElement({ map: m, position: focus, content: target(), zIndex: 10 });
    if (reduce) {
      m.setCenter(focus);
      m.setZoom(9);
      return;
    }
    m.setZoom(Math.min(m.getZoom() ?? 2, 3));
    timers.push(setTimeout(() => m.panTo(focus), 250));
    [5, 7, 9].forEach((z, i) => timers.push(setTimeout(() => m.setZoom(z), 900 + i * 380)));
    return () => timers.forEach(clearTimeout);
  }, [ready, focus]);

  if (!MAPS_KEY) return null;
  return <div ref={box} aria-hidden="true" className={className} />;
}

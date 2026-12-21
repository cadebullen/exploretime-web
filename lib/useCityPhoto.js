"use client";

import { useEffect, useState } from "react";
import { cachedJson, TTL } from "@/lib/apiCache";

const photoUrl = (name, width) => `/api/place-photo?name=${encodeURIComponent(name)}&w=${width}`;

async function photoFor(placeId, width) {
  const d = await cachedJson(`/api/place-details?id=${encodeURIComponent(placeId)}`, { ttl: TTL.day });
  const name = d?.place?.photoName;
  return name ? photoUrl(name, width) : null;
}

// A photo of a destination from Google Places, by its place id. Returns the
// image URL (through /api/place-photo, so the key stays on the server), or
// null while loading or when there isn't one.
export function useCityPhoto(placeId, width = 800) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    setUrl(null);
    if (!placeId) return;
    let cancelled = false;
    photoFor(placeId, width)
      .then((u) => !cancelled && setUrl(u))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [placeId, width]);
  return url;
}

// For a full-width photo: { src, srcSet } so the browser picks a size that
// fits the screen (sharp on large and high-density displays, light on
// phones). Pair with sizes="100vw".
const WIDTHS = [800, 1200, 1600, 2400];
export function useCityPhotoSet(placeId) {
  const [set, setSet] = useState(null);
  useEffect(() => {
    setSet(null);
    if (!placeId) return;
    let cancelled = false;
    cachedJson(`/api/place-details?id=${encodeURIComponent(placeId)}`, { ttl: TTL.day })
      .then((d) => {
        const name = d?.place?.photoName;
        if (cancelled || !name) return;
        setSet({ src: photoUrl(name, 1600), srcSet: WIDTHS.map((w) => `${photoUrl(name, w)} ${w}w`).join(", ") });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [placeId]);
  return set;
}

// Photos for many places at once: { placeId: url }. Capped so a long trip
// list doesn't fire dozens of lookups.
export function useCityPhotos(placeIds, width = 160, max = 40) {
  const key = [...new Set(placeIds.filter(Boolean))].slice(0, max).join(",");
  const [urls, setUrls] = useState({});
  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    key.split(",").forEach((id) =>
      photoFor(id, width)
        .then((u) => !cancelled && u && setUrls((m) => (m[id] === u ? m : { ...m, [id]: u })))
        .catch(() => {}),
    );
    return () => {
      cancelled = true;
    };
  }, [key, width]);
  return urls;
}

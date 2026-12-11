"use client";

import { useEffect, useState } from "react";
import { cachedJson, TTL } from "@/lib/apiCache";

// A photo of a destination from Google Places, by its place id. Returns the
// image URL (through /api/place-photo, so the key stays on the server), or
// null while loading or when there isn't one.
export function useCityPhoto(placeId, width = 800) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    if (!placeId) return setUrl(null);
    let cancelled = false;
    cachedJson(`/api/place-details?id=${encodeURIComponent(placeId)}`, { ttl: TTL.day })
      .then((d) => {
        if (cancelled) return;
        const name = d?.place?.photoName;
        setUrl(name ? `/api/place-photo?name=${encodeURIComponent(name)}&w=${width}` : null);
      })
      .catch(() => !cancelled && setUrl(null));
    return () => {
      cancelled = true;
    };
  }, [placeId, width]);
  return url;
}

"use client";

import { cachedJson, TTL } from "@/lib/apiCache";
import { useEffect } from "react";
import { useKeyed } from "@/lib/useClient";
import { dayKey } from "@/lib/utils";

// The /api/day-weather result for one date of a trip: forecast or typical
// weather by time of day, plus the destination's time zone.
// undefined while loading, null when unavailable.
export function useDayWeather(trip, date) {
  const key = date ? dayKey(date) : null;
  const placeId = trip?.placeId ?? null;
  const reqKey = placeId && key ? `${placeId}|${key}` : null;
  const [data, setFor] = useKeyed(reqKey, undefined);
  useEffect(() => {
    if (!reqKey) return;
    let cancelled = false;
    cachedJson(`/api/day-weather?date=${key}&placeId=${encodeURIComponent(placeId)}`, { ttl: TTL.long })
      .then((d) => !cancelled && setFor(reqKey, d && !d.error ? d : null))
      .catch(() => !cancelled && setFor(reqKey, null));
    return () => {
      cancelled = true;
    };
  }, [reqKey, key, placeId, setFor]);
  return reqKey ? data : null;
}

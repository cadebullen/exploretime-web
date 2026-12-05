"use client";

import { cachedJson, TTL } from "@/lib/apiCache";
import { useEffect, useState } from "react";
import { dayKey } from "@/lib/utils";

// The /api/day-weather result for one date of a trip: forecast or typical
// weather by time of day, plus the destination's time zone.
// undefined while loading, null when unavailable.
export function useDayWeather(trip, date) {
  const [data, setData] = useState(undefined);
  const key = date ? dayKey(date) : null;
  useEffect(() => {
    if (!trip?.placeId || !key) {
      setData(null);
      return;
    }
    let cancelled = false;
    cachedJson(`/api/day-weather?date=${key}&placeId=${encodeURIComponent(trip.placeId)}`, { ttl: TTL.long })
      .then((d) => !cancelled && setData(d && !d.error ? d : null))
      .catch(() => !cancelled && setData(null));
    return () => {
      cancelled = true;
    };
  }, [trip?.placeId, key]);
  return data;
}

"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { getProfilesByIds } from "@/lib/social";
import { cachedJson, TTL } from "@/lib/apiCache";

// Public trips other travelers shared, newest first, with their owners'
// profiles and map positions. { trips: null } while loading; an empty list
// when the account service isn't set up or nobody has shared one.
export function useCommunityTrips(limit = 30) {
  const { configured, supabase } = useAuth();
  const [state, setState] = useState({ trips: null, owners: {}, coords: {} });

  useEffect(() => {
    if (!configured || !supabase) return; // not set up, or the client is still loading
    let cancelled = false;
    (async () => {
      const { data, error } = await supabase
        .from("trips")
        .select("id, owner_id, destination, place_id, start_date, end_date")
        .eq("visibility", "public")
        .order("created_at", { ascending: false })
        .limit(limit);
      if (error) throw error;
      const trips = data ?? [];
      const owners = trips.length ? await getProfilesByIds(supabase, trips.map((t) => t.owner_id)) : {};
      if (!cancelled) setState({ trips, owners, coords: {} });
      const ids = [...new Set(trips.map((t) => t.place_id).filter(Boolean))].slice(0, 50);
      if (!ids.length) return;
      const d = await cachedJson(`/api/place-locations?ids=${ids.map(encodeURIComponent).join(",")}`, { ttl: TTL.day });
      if (!cancelled) setState((s) => ({ ...s, coords: d.locations ?? {} }));
    })().catch(() => !cancelled && setState((s) => ({ ...s, trips: s.trips ?? [] })));
    return () => {
      cancelled = true;
    };
  }, [configured, supabase, limit]);

  // Without the account service there's nothing to load. (While its client
  // loads, `state` still says loading: trips null.)
  return configured ? state : NONE;
}

const NONE = { trips: [], owners: {}, coords: {} };

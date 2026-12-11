"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/components/AuthProvider";
import { getProfilesByIds } from "@/lib/social";
import { useCityPhoto } from "@/lib/useCityPhoto";

const TINTS = ["bg-lagoon-tint", "bg-marigold-tint", "bg-booked-tint"];

function tripDays(t) {
  return Math.round((new Date(t.end_date) - new Date(t.start_date)) / 86400000) + 1;
}

function TripTile({ trip, owner, index }) {
  const photo = useCityPhoto(trip.place_id, 700);
  const [ok, setOk] = useState(true);
  const city = trip.destination.split(",")[0];
  const days = tripDays(trip);
  const by = owner?.display_name || (owner?.username ? `@${owner.username}` : "a traveler");
  return (
    <Link href={`/community/trip/${trip.id}`} className="group block text-ink no-underline">
      <div className={`relative h-[220px] overflow-hidden rounded-md ${TINTS[index % TINTS.length]}`}>
        {photo && ok && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photo} alt={`${city}`} loading="lazy" onError={() => setOk(false)} className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" />
        )}
      </div>
      <p className="mt-3 font-display text-[clamp(34px,5vw,44px)] font-black uppercase leading-[0.9]">{city}</p>
      <p className="mt-1.5 text-ink-muted">
        {days} day{days === 1 ? "" : "s"} by {by}
      </p>
    </Link>
  );
}

// Public trips other travelers shared, newest first. Hidden when the account
// service isn't set up or nobody has shared a trip yet.
export default function PopularTrips({ limit = 3 }) {
  const { configured, supabase } = useAuth();
  const [state, setState] = useState({ trips: null, owners: {} });

  useEffect(() => {
    if (!configured || !supabase) return;
    let cancelled = false;
    (async () => {
      try {
        const { data, error } = await supabase
          .from("trips")
          .select("id, owner_id, destination, place_id, start_date, end_date")
          .eq("visibility", "public")
          .order("created_at", { ascending: false })
          .limit(limit);
        if (error) throw error;
        const trips = data ?? [];
        const owners = trips.length ? await getProfilesByIds(supabase, trips.map((t) => t.owner_id)) : {};
        if (!cancelled) setState({ trips, owners });
      } catch {
        if (!cancelled) setState({ trips: [], owners: {} });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [configured, supabase, limit]);

  if (!state.trips?.length) return null;

  return (
    <section aria-labelledby="pop-h" className="mb-16">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 id="pop-h" className="font-display text-[clamp(34px,5vw,44px)] font-extrabold leading-tight">
          Trips travelers just shared
        </h2>
        <Link href="/community" className="font-semibold text-link">
          See all shared trips
        </Link>
      </div>
      <div className="mt-5 grid grid-cols-[repeat(auto-fit,minmax(260px,1fr))] gap-5">
        {state.trips.map((t, i) => (
          <TripTile key={t.id} trip={t} owner={state.owners[t.owner_id]} index={i} />
        ))}
      </div>
    </section>
  );
}

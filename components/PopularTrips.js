"use client";

import { useState } from "react";
import Link from "next/link";
import { useCityPhoto } from "@/lib/useCityPhoto";
import { displayName } from "@/lib/social";

const TINTS = ["bg-lagoon-tint", "bg-marigold-tint", "bg-booked-tint"];
const TILTS = ["-rotate-2", "rotate-[1.5deg]", "-rotate-1", "rotate-2", "-rotate-[1.5deg]", "rotate-1"];

function tripDays(t) {
  return Math.round((new Date(t.end_date) - new Date(t.start_date)) / 86400000) + 1;
}

const month = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString("en-US", { month: "long", year: "numeric" });

function Postcard({ trip, owner, index }) {
  const photo = useCityPhoto(trip.place_id, 600);
  const [ok, setOk] = useState(true);
  const city = trip.destination.split(",")[0];
  const country = trip.destination.split(",").slice(-1)[0].trim();
  const days = tripDays(trip);
  return (
    <li className="shrink-0 snap-start py-4 first:pl-1">
      <Link
        href={`/community/trip/${trip.id}`}
        className={`group block w-[280px] rounded-sm bg-surface p-3 pb-4 text-ink no-underline shadow-pop transition-transform duration-200 hover:rotate-0 hover:-translate-y-1 focus-visible:rotate-0 sm:w-[300px] ${TILTS[index % TILTS.length]}`}
      >
        <div className={`relative h-[190px] overflow-hidden rounded-[3px] ${TINTS[index % TINTS.length]}`}>
          {photo && ok && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photo} alt="" loading="lazy" onError={() => setOk(false)} className="h-full w-full object-cover" />
          )}
          <span className="absolute right-2.5 top-2.5 flex h-[58px] w-[58px] rotate-6 flex-col items-center justify-center rounded-full border-2 border-dashed border-[#132238] bg-marigold text-[#132238]">
            <strong className="font-display text-[22px] font-black leading-none">{days}</strong>
            <span className="text-[11px] font-bold leading-none">day{days === 1 ? "" : "s"}</span>
          </span>
        </div>
        <p className="mt-3 truncate font-display text-[38px] font-black uppercase leading-[0.9]">{city}</p>
        <p className="mt-1.5 flex justify-between gap-2 text-sm text-ink-muted">
          <span className="truncate">{country !== city ? country : month(trip.start_date)}</span>
          <span className="shrink-0">by {displayName(owner)}</span>
        </p>
      </Link>
    </li>
  );
}

// Trips other travelers shared, as a row of postcards you scroll sideways.
// Pass the result of useCommunityTrips(); renders nothing until there's one.
export default function PopularTrips({ shared, limit = 8 }) {
  const trips = shared?.trips?.slice(0, limit) ?? [];
  if (!trips.length) return null;
  return (
    <section aria-labelledby="pop-h" className="mb-16">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 id="pop-h" className="font-display text-[clamp(34px,5vw,44px)] font-extrabold leading-tight">
          Postcards from travelers
        </h2>
        <Link href="/community" className="font-semibold text-link">
          See all shared trips
        </Link>
      </div>
      <p className="mt-1 text-ink-muted">Trips people shared lately. Open one to copy the plan.</p>
      <ul className="-mx-4 mt-3 flex snap-x gap-6 overflow-x-auto px-4 pb-4 sm:-mx-8 sm:px-8">
        {trips.map((t, i) => (
          <Postcard key={t.id} trip={t} owner={shared.owners[t.owner_id]} index={i} />
        ))}
      </ul>
    </section>
  );
}

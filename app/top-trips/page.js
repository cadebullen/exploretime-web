"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import PageShell from "@/components/PageShell";
import TopTripsPlaceholder from "@/components/TopTripsPlaceholder";
import { useAuth } from "@/components/AuthProvider";
import { topTrips, getProfilesByIds, displayName } from "@/lib/social";
import { h1 } from "@/lib/ui";

// Public trips ranked by what travelers thought after following them
// (the trip_rankings view: a weighted average, the owner's own review left out).
export default function TopTripsPage() {
  const { configured, supabase } = useAuth();
  const [rows, setRows] = useState(null);
  const [people, setPeople] = useState({});
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!supabase) return;
    topTrips(supabase)
      .then(async (list) => {
        setRows(list);
        setPeople(await getProfilesByIds(supabase, list.map((r) => r.owner_id)));
      })
      .catch(() => {
        setError(true);
        setRows([]);
      });
  }, [supabase]);

  if (!configured) return <TopTripsPlaceholder />;

  return (
    <PageShell width="max-w-[1000px]">
      <Link href="/community" className="font-semibold text-link">Back to Community</Link>
      <h1 className={`${h1} mt-4`}>Top trips</h1>
      <p className="mt-2 text-ink-muted">Trip plans ranked by what travelers thought after following them.</p>

      {error && <p role="alert" className="mt-6 rounded-md bg-marigold-tint px-4 py-3 text-marigold-ink">Couldn&apos;t load the rankings. Try again in a moment.</p>}
      {rows === null && <p className="mt-6 text-ink-muted">Loading…</p>}
      {rows?.length === 0 && !error && (
        <div className="mt-6 rounded-md border-2 border-dashed border-field-border px-7 py-8">
          <p className="font-display text-[clamp(32px,4.5vw,40px)] font-extrabold leading-none">No ranked trips yet</p>
          <p className="mt-2 text-ink-muted">A shared trip shows up here once 5 other travelers have rated its plan.</p>
          <Link href="/community" className="mt-4 inline-block font-semibold text-link">Find trips to rate in Community</Link>
        </div>
      )}
      {rows?.length > 0 && (
        <ol className="mt-6 border-t border-line">
          {rows.map((r, i) => {
            const p = people[r.owner_id];
            return (
              <li key={r.trip_id} className="flex flex-wrap items-center gap-5 border-b border-line py-5">
                <span className="w-12 font-display text-5xl font-black">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <p className="text-xl font-bold">{r.destination.split(",")[0]}</p>
                  <p className="text-ink-muted">
                    by {p?.username ? <Link href={`/u/${p.username}`} className="text-link">{displayName(p)}</Link> : displayName(p)}
                  </p>
                </div>
                {[[r.avg_rating, "Average rating"], [r.review_count, "Reviews"]].map(([v, l]) => (
                  <p key={l} className="w-28 text-center">
                    <strong className="block font-display text-3xl font-extrabold">{v}</strong>
                    <span className="text-sm text-ink-muted">{l}</span>
                  </p>
                ))}
                <Link href={`/community/trip/${r.trip_id}`} className="font-semibold text-link">View trip</Link>
              </li>
            );
          })}
        </ol>
      )}
      <p className="mt-6 text-sm text-ink-muted">
        Plans need at least 5 reviews to be ranked. Ratings are weighted by how
        many people reviewed, so a plan with two perfect reviews doesn&apos;t
        jump ahead of one with forty strong ones.
      </p>
    </PageShell>
  );
}

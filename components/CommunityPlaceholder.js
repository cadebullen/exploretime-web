"use client";

import { useStored } from "@/lib/useClient";
import { useEffect, useState } from "react";
import Link from "next/link";
import PageShell from "@/components/PageShell";
import { PlaceholderBanner } from "@/components/Placeholder";
import { getTrips } from "@/lib/storage";
import { btnOutline, btnPrimary, card, h1, input } from "@/lib/ui";

const KINDS = ["Everything", "Trips", "Stays", "Food", "Activities"];

// PLACEHOLDER: the design's community feed. Everything here needs accounts
// and a backend; the layout uses bracketed placeholders, not real people.
export default function CommunityPlaceholder() {
  const [kind, setKind] = useState("Everything");
  const [cities] = useStored(() => [...new Set(getTrips().map((t) => t.destination.split(",")[0]))], [], []);

  const posts = [
    { kind: "Trips", what: "posted a trip", title: "[CITY]", sub: "[N] days in [MONTH]", items: ["[DAY 1 HIGHLIGHT]", "[DAY 2 HIGHLIGHT]", "[DAY 3 HIGHLIGHT]"] },
    { kind: "Stays", what: "recommends a hotel in [CITY]", title: "[HOTEL NAME]", sub: "Hotel. [NEIGHBORHOOD]", items: [] },
    { kind: "Food", what: "recommends a restaurant in [CITY]", title: "[RESTAURANT NAME]", sub: "Restaurant. [WHAT TO ORDER]", items: [] },
  ].filter((p) => kind === "Everything" || p.kind === kind);

  return (
    <PageShell>
      <PlaceholderBanner>
        Community needs accounts and a server, so this page shows the design&apos;s
        layout with placeholder posts. Nothing here is real yet.
      </PlaceholderBanner>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className={h1}>Community</h1>
          <p className="mt-2 text-ink-muted">Trips, stays and meals from travelers who&apos;ve been there.</p>
        </div>
        <div className="flex gap-2.5">
          <Link href="/top-trips" className={btnOutline}>Top trips</Link>
          <button type="button" disabled className={btnPrimary}>Post a trip</button>
        </div>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        {KINDS.map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={kind === k}
            onClick={() => setKind(k)}
            className={`min-h-11 rounded-full border px-4 font-semibold ${kind === k ? "border-ink-surface bg-ink-surface text-[#F1F4F2]" : "border-line bg-surface"}`}
          >
            {k}
          </button>
        ))}
        <label className="ml-auto flex items-center gap-2 font-semibold">
          Destination
          <select className={`${input} w-auto font-normal`}>
            <option>Anywhere</option>
            {cities.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
      </div>

      <section aria-label="Feed" className="mt-6 max-w-[860px] space-y-5">
        {posts.map((p, i) => (
          <article key={i} className={card}>
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-ink-surface font-bold text-[#F1F4F2]">[ ]</span>
              <p>
                <Link href="/profile" className="font-bold text-link">[TRAVELER NAME]</Link> {p.what}
                <span className="block text-sm text-ink-muted">[WHEN]</span>
              </p>
            </div>
            <div className="mt-4 flex flex-wrap gap-5">
              <div className="flex-[1_1_240px]">
                <p className="text-ink-muted">{p.sub}</p>
                <h2 className="font-display text-[clamp(36px,5.5vw,48px)] font-black uppercase leading-[0.9]">{p.title}</h2>
                {p.items.length > 0 && (
                  <ol className="mt-3 list-decimal space-y-1 pl-5">
                    {p.items.map((it) => (
                      <li key={it}>{it}</li>
                    ))}
                  </ol>
                )}
              </div>
              <div className="grid flex-[1_1_240px] grid-cols-2 gap-2">
                {[0, 1, 2, 3].map((n) => (
                  <div key={n} className="flex h-24 items-center justify-center rounded-sm bg-lagoon-tint text-sm text-ink-muted">[PHOTO]</div>
                ))}
              </div>
            </div>
            <p className="mt-4 leading-relaxed">[WHAT THEY&apos;D TELL A FRIEND]</p>
            {p.kind === "Trips" && (
              <div className="mt-4 flex flex-wrap gap-3">
                <Link href="/community/trip" className={btnOutline}>See ratings by stop</Link>
                <button type="button" disabled className={btnPrimary}>Copy to my trips</button>
              </div>
            )}
          </article>
        ))}
      </section>
    </PageShell>
  );
}

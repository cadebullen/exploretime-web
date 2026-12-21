"use client";

import { useKeyed, useStored } from "@/lib/useClient";
import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import PageShell from "@/components/PageShell";
import { useAuth } from "@/components/AuthProvider";
import { getTrips, getTripData, dayPath, tripPath } from "@/lib/storage";
import { allStops, shortDate } from "@/lib/tripPlan";
import { btnInk, h1, input } from "@/lib/ui";

const TABS = ["All", "Trips", "Places", "Notes", "Community", "People"];

// The design's search results, over what's saved in this browser: your
// trips, the places in your plans, and your notes and tips.
function Search() {
  const router = useRouter();
  const params = useSearchParams();
  const urlQ = params.get("q") ?? "";
  const [q, setQ] = useState(urlQ);
  const [term, setTerm] = useState(urlQ);
  const [tab, setTab] = useState("All");
  // A new ?q= in the address (from the header search) replaces the search.
  const [fromUrl, setFromUrl] = useState(urlQ);
  if (urlQ !== fromUrl) {
    setFromUrl(urlQ);
    setQ(urlQ);
    setTerm(urlQ);
  }

  const [index] = useStored(() => {
    const items = [];
    for (const t of getTrips()) {
      const city = t.destination.split(",")[0];
      items.push({ group: "Trips", title: t.destination, meta: `${new Date(t.startDate).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}`, href: dayPath(t, 1) });
      for (const { day, stop } of allStops(t)) {
        items.push({ group: "Places", title: stop.name, meta: `${city}, ${day.label} (${shortDate(day.date)}). ${stop.address ?? ""}`, href: dayPath(t, day.n), text: stop.note ?? "" });
      }
      for (const tip of getTripData(t, "tips", [])) {
        items.push({ group: "Notes", title: tip.text, meta: `${city} tip, ${tip.topic}`, href: tripPath(t, "essentials") });
      }
    }
    return items;
  }, [], []);

  // Other travelers: public trips, posts and people (when accounts are on).
  const { supabase } = useAuth();
  const remoteTerm = supabase && term.trim().length >= 2 ? term.trim() : null;
  const [remoteFound, setFor] = useKeyed(remoteTerm, []);
  const remote = remoteTerm ? remoteFound : [];
  useEffect(() => {
    const s = remoteTerm;
    if (!s) return;
    const setRemote = (list) => setFor(s, list);
    let cancelled = false;
    const like = `%${s.replace(/[%_,()]/g, " ")}%`;
    Promise.all([
      supabase.from("trips").select("id, destination, start_date, end_date, owner_id").neq("visibility", "private").ilike("destination", like).order("created_at", { ascending: false }).limit(10),
      supabase.from("posts").select("id, body, destination, author_id, trip_id").or(`body.ilike.${like},destination.ilike.${like}`).order("created_at", { ascending: false }).limit(10),
      supabase.from("profiles").select("id, username, display_name, home_city").or(`username.ilike.${like},display_name.ilike.${like}`).limit(10),
    ])
      .then(([trips, posts, people]) => {
        if (cancelled) return;
        const snippet = (t) => (t.length > 90 ? `${t.slice(0, 87)}…` : t);
        setRemote([
          ...(trips.data ?? []).map((t) => ({ group: "Community", title: `${t.destination.split(",")[0]} trip`, meta: `Shared trip, ${t.start_date} to ${t.end_date}`, href: `/community/trip/${t.id}` })),
          ...(posts.data ?? []).map((p) => ({ group: "Community", title: snippet(p.body), meta: `Post${p.destination ? ` about ${p.destination.split(",")[0]}` : ""}`, href: p.trip_id ? `/community/trip/${p.trip_id}` : "/community" })),
          ...(people.data ?? []).filter((p) => p.username).map((p) => ({ group: "People", title: p.display_name || `@${p.username}`, meta: [`@${p.username}`, p.home_city].filter(Boolean).join(", "), href: `/u/${p.username}` })),
        ]);
      })
      .catch(() => !cancelled && setRemote([]));
    return () => {
      cancelled = true;
    };
  }, [supabase, remoteTerm, setFor]);

  const results = useMemo(() => {
    const s = term.trim().toLowerCase();
    if (!s) return [];
    return [...index.filter((it) => `${it.title} ${it.meta} ${it.text ?? ""}`.toLowerCase().includes(s)), ...remote];
  }, [index, term, remote]);
  const shown = tab === "All" ? results : results.filter((r) => r.group === tab);
  const groups = TABS.slice(1).map((g) => [g, shown.filter((r) => r.group === g)]).filter(([, l]) => l.length);

  return (
    <PageShell width="max-w-[1000px]">
      <form
        role="search"
        aria-label="Search your trips"
        onSubmit={(e) => {
          e.preventDefault();
          setTerm(q);
          router.replace(`/search?q=${encodeURIComponent(q.trim())}`);
        }}
        className="flex gap-2"
      >
        <label htmlFor="sq" className="sr-only">Search</label>
        <input id="sq" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Trips, places, notes" className={`${input} text-lg`} />
        <button type="submit" className={btnInk}>Search</button>
      </form>

      <h1 className={`${h1} mt-8`}>
        {term.trim() ? `${results.length} result${results.length === 1 ? "" : "s"} for “${term.trim()}”` : "Search your trips"}
      </h1>

      {term.trim() && (
        <div role="tablist" className="mt-5 no-scrollbar flex gap-1 overflow-x-auto border-b border-line">
          {TABS.map((t) => (
            <button
              key={t}
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={`min-h-11 shrink-0 px-4 font-semibold ${tab === t ? "text-ink shadow-[inset_0_-3px_0_var(--marigold)]" : "text-ink-muted"}`}
            >
              {t} ({t === "All" ? results.length : results.filter((r) => r.group === t).length})
            </button>
          ))}
        </div>
      )}

      {groups.map(([g, list]) => (
        <section key={g} className="mt-8">
          <h2 className="text-xl font-bold">{g}</h2>
          <ul className="mt-2 border-t border-line">
            {list.map((it, i) => (
              <li key={i} className="border-b border-line py-3">
                <Link href={it.href} className="font-semibold text-link">{it.title}</Link>
                <p className="text-sm text-ink-muted">{it.meta}</p>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {term.trim() && !results.length && (
        <p className="mt-6 text-ink-muted">
          Nothing matches. Search covers your trips, the places in your plans,
          your notes{supabase ? ", and trips, posts and people shared in Community" : ""}.
        </p>
      )}
    </PageShell>
  );
}

export default function SearchPage() {
  return (
    <Suspense fallback={null}>
      <Search />
    </Suspense>
  );
}

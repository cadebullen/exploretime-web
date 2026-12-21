"use client";

import { useIsClient, useStored } from "@/lib/useClient";
import { useEffect, useMemo, useState } from "react";
import PageShell from "@/components/PageShell";
import AirportField from "@/components/AirportField";
import { getTrips, getActiveTrip, getTripData, saveTripData } from "@/lib/storage";
import { getHomeCurrency, formatMoney } from "@/lib/prefs";
import { cachedJson, readApi, TTL } from "@/lib/apiCache";
import { clockOf, dayOf, durationLabel, stopsLabel, filterFares, fareTags, LEAVES, SORTS, nextMonths, monthName } from "@/lib/flightsView";
import { btnInk, btnOutline, btnPrimary, card, h1, h2, input, label } from "@/lib/ui";

const HOME_AIRPORT_KEY = "homeAirport"; // display preference, stays in this browser
const isoDay = (d) => new Date(d).toISOString().slice(0, 10);
const short = (iso) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
const city = (t) => t.destination.split(",")[0];

// ── Your flights: ones you booked, saved with the trip (syncs) ───────────

function FlightCard({ f, onDelete }) {
  return (
    <div className={`${card} flex flex-col gap-3`}>
      <p className="text-sm text-ink-muted">
        {f.date ? new Date(`${f.date}T12:00:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }) : ""}. {f.airline} {f.number}
      </p>
      <div className="flex items-center gap-4">
        <div>
          <p className="font-display text-4xl font-extrabold leading-none">{f.from}</p>
          <p className="font-semibold">{f.departs}</p>
        </div>
        <span aria-hidden="true" className="h-0.5 flex-1 bg-line" />
        <div className="text-right">
          <p className="font-display text-4xl font-extrabold leading-none">{f.to}</p>
          <p className="font-semibold">{f.arrives}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="text-ink-muted">
          {f.seat ? `Seat ${f.seat}. ` : ""}
          {f.ref ? `Booking ${f.ref}` : ""}
        </span>
        <button type="button" onClick={onDelete} className="font-semibold text-danger underline">Delete</button>
      </div>
    </div>
  );
}

function AddFlight({ trip, onAdd, onCancel }) {
  const [f, setF] = useState({ date: isoDay(trip.startDate), airline: "", number: "", from: "", departs: "", to: "", arrives: "", seat: "", ref: "" });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const fields = [
    ["date", "Date", "date"],
    ["airline", "Airline", "text", "TAP Air Portugal"],
    ["number", "Flight number", "text", "TP 204"],
    ["from", "From", "text", "JFK"],
    ["departs", "Leaves at", "time"],
    ["to", "To", "text", "LIS"],
    ["arrives", "Arrives at", "time"],
    ["seat", "Seat (optional)", "text"],
    ["ref", "Booking reference (optional)", "text"],
  ];
  return (
    <form
      className={`${card} space-y-4`}
      onSubmit={(e) => {
        e.preventDefault();
        if (!f.from.trim() || !f.to.trim()) return;
        onAdd({ ...f, id: `flight:${Date.now()}`, from: f.from.trim().toUpperCase(), to: f.to.trim().toUpperCase() });
      }}
    >
      <h3 className={h2}>Add a flight you booked for {city(trip)}</h3>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {fields.map(([k, l, type, ph]) => (
          <div key={k} className="flex flex-col gap-1.5">
            <label htmlFor={`af-${k}`} className={label}>{l}</label>
            <input id={`af-${k}`} type={type} value={f[k]} onChange={set(k)} placeholder={ph} maxLength={60} required={["from", "to", "date"].includes(k)} className={input} />
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className={btnPrimary}>Save flight</button>
        <button type="button" onClick={onCancel} className="min-h-11 font-semibold text-link underline">Cancel</button>
      </div>
    </form>
  );
}

// ── Page ─────────────────────────────────────────────────────────────────

// The design's Flights page: your booked flights per trip, then search.
// Fares are recent cached prices from Aviasales for one adult; every search
// also offers prefilled links to booking sites. ExploreTime doesn't sell
// tickets.
export default function FlightsPage() {
  const upcoming = () => getTrips().filter((t) => new Date(t.endDate) >= new Date(Date.now() - 86400000));
  const [trips] = useStored(upcoming, [], []);
  const [saved, setSaved] = useStored(() => Object.fromEntries(upcoming().map((t) => [t.id, getTripData(t, "flights", [])])), [], {}); // trip id -> flights
  const [adding, setAdding] = useState(null); // trip id
  const [form, setForm] = useState({ from: null, to: null, depart: "", ret: "", adults: 1 });
  const [forTrip, setForTrip] = useState(null);
  const [result, setResult] = useState(null); // prices response
  const [months, setMonths] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [filters, setFilters] = useState({ stops: "any", leaves: "any", airline: "all", sort: "price" });
  const [currency] = useStored(getHomeCurrency, [], "USD");

  // The city airport code for a trip's destination fills "To".
  const lookupCity = (t) =>
    cachedJson(`/api/flights/places?term=${encodeURIComponent(city(t))}`, { ttl: TTL.day })
      .then((data) => {
        const best = (data.places ?? []).find((p) => p.type === "city") ?? data.places?.[0];
        if (best) setForm((f) => ({ ...f, to: best }));
      })
      .catch(() => {});

  // Fills the search for a trip: its dates, and its city as the destination.
  const pickTrip = (t) => {
    setForTrip(t.id);
    setResult(null);
    setForm((f) => ({ ...f, depart: isoDay(t.startDate), ret: isoDay(t.endDate) }));
    lookupCity(t);
  };

  // First visit in the browser: your home airport, and the trip you were
  // last looking at.
  const isClient = useIsClient();
  const [started, setStarted] = useState(false);
  const [startTrip, setStartTrip] = useState(null);
  if (isClient && !started) {
    setStarted(true);
    let home = null;
    try {
      home = JSON.parse(localStorage.getItem(HOME_AIRPORT_KEY) ?? "null");
    } catch {}
    const t = getActiveTrip();
    const active = t && upcoming().some((x) => x.id === t.id) ? t : null;
    setForm((f) => ({
      ...f,
      ...(home ? { from: home } : {}),
      ...(active ? { depart: isoDay(active.startDate), ret: isoDay(active.endDate) } : {}),
    }));
    if (active) {
      setForTrip(active.id);
      setStartTrip(active);
    }
  }
  useEffect(() => {
    if (startTrip) lookupCity(startTrip);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startTrip]);

  const saveFlights = (t, list) => {
    setSaved((s) => ({ ...s, [t.id]: list }));
    saveTripData(t, "flights", list);
  };

  const search = async (e) => {
    e?.preventDefault();
    if (!form.from || !form.to) return setError("Pick both airports from the suggestions.");
    if (!form.depart) return setError("Pick the day you leave.");
    setError(null);
    setBusy(true);
    try {
      localStorage.setItem(HOME_AIRPORT_KEY, JSON.stringify(form.from));
    } catch {}
    const q = new URLSearchParams({ origin: form.from.code, destination: form.to.code, depart: form.depart, adults: String(form.adults), currency });
    if (form.ret) q.set("return", form.ret);
    try {
      const [prices, monthsData] = await Promise.all([
        readApi(await fetch(`/api/flights/prices?${q}`)),
        cachedJson(`/api/flights/months?origin=${form.from.code}&destination=${form.to.code}&currency=${currency}`, { ttl: TTL.long }),
      ]);
      if (prices.error && !prices.links) setError(prices.error);
      setResult(prices);
      setMonths(monthsData?.configured ? monthsData.months ?? [] : null);
    } catch {
      setError("Couldn't reach the server. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const fares = useMemo(() => result?.fares ?? [], [result]);
  const shown = useMemo(() => filterFares(fares, filters), [fares, filters]);
  const tags = useMemo(() => fareTags(fares), [fares]);
  const airlines = [...new Set(fares.map((f) => f.airline).filter(Boolean))].sort();
  const departMonth = form.depart.slice(0, 7);
  const trip = trips.find((t) => t.id === forTrip);
  const toName = form.to ? (form.to.type === "city" ? form.to.name : form.to.city || form.to.name) : trip ? city(trip) : "";
  const fromName = form.from ? (form.from.type === "city" ? form.from.name : form.from.city || form.from.name) : "";
  const monthRow = nextMonths(12).map((m) => [m, months?.find((x) => x.month === m) ?? null]);
  const maxPrice = Math.max(1, ...monthRow.map(([, x]) => x?.price ?? 0));

  return (
    <PageShell>
      <h1 className={h1}>Flights</h1>

      <section className="mt-8">
        <h2 className={h2}>Your flights</h2>
        {trips.length === 0 && <p className="mt-2 text-ink-muted">No upcoming trips.</p>}
        <div className="mt-3 space-y-6">
          {trips.map((t) => {
            const list = saved[t.id] ?? [];
            return (
              <div key={t.id}>
                <div className="flex flex-wrap items-baseline justify-between gap-3">
                  <p className="font-semibold">
                    {city(t)}, {short(t.startDate)} to {short(t.endDate)}
                  </p>
                  <div className="flex flex-wrap gap-4">
                    <button type="button" onClick={() => setAdding(adding === t.id ? null : t.id)} className="font-semibold text-link">
                      Add a flight you booked
                    </button>
                    <a href="#search-h" onClick={() => pickTrip(t)} className="font-semibold text-link">
                      Search flights for {city(t)}
                    </a>
                  </div>
                </div>
                {adding === t.id && (
                  <div className="mt-3">
                    <AddFlight
                      trip={t}
                      onCancel={() => setAdding(null)}
                      onAdd={(f) => {
                        saveFlights(t, [...list, f].sort((a, b) => (a.date + a.departs < b.date + b.departs ? -1 : 1)));
                        setAdding(null);
                      }}
                    />
                  </div>
                )}
                {list.length ? (
                  <div className="mt-3 grid gap-4 md:grid-cols-2">
                    {list.map((f) => (
                      <FlightCard key={f.id} f={f} onDelete={() => saveFlights(t, list.filter((x) => x.id !== f.id))} />
                    ))}
                  </div>
                ) : (
                  adding !== t.id && <p className="mt-1 text-ink-muted">No flights saved yet.</p>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <section className="mt-12">
        <h2 id="search-h" className="scroll-mt-28 font-display text-[clamp(32px,4.5vw,40px)] font-extrabold leading-tight">
          Find flights{toName ? ` to ${toName}` : ""}
        </h2>
        {trips.length > 1 && (
          <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Fill in a trip">
            {trips.map((t) => (
              <button key={t.id} type="button" aria-pressed={forTrip === t.id} onClick={() => pickTrip(t)} className={`min-h-11 rounded-full border px-4 font-semibold ${forTrip === t.id ? "border-ink-surface bg-ink-surface text-[#F1F4F2]" : "border-line bg-surface"}`}>
                {city(t)}
              </button>
            ))}
          </div>
        )}

        <form onSubmit={search} className={`${card} mt-4 flex flex-wrap items-end gap-3.5`}>
          <AirportField id="ffrom" label="From" value={form.from} onChange={(p) => setForm((f) => ({ ...f, from: p }))} placeholder="Your city or airport" />
          <AirportField id="fto" label="To" value={form.to} onChange={(p) => setForm((f) => ({ ...f, to: p }))} placeholder="City or airport" />
          <div className="flex flex-[1_1_150px] flex-col gap-1.5">
            <label htmlFor="fdep" className={label}>Leave</label>
            <input id="fdep" type="date" value={form.depart} onChange={(e) => setForm({ ...form, depart: e.target.value })} className={input} />
          </div>
          <div className="flex flex-[1_1_150px] flex-col gap-1.5">
            <label htmlFor="fret" className={label}>Return (optional)</label>
            <input id="fret" type="date" min={form.depart} value={form.ret} onChange={(e) => setForm({ ...form, ret: e.target.value })} className={input} />
          </div>
          <div className="flex w-28 flex-col gap-1.5">
            <label htmlFor="fpax" className={label}>Travelers</label>
            <input id="fpax" type="number" min={1} max={9} value={form.adults} onChange={(e) => setForm({ ...form, adults: Math.min(9, Math.max(1, Number(e.target.value) || 1)) })} className={input} />
          </div>
          <button type="submit" disabled={busy} className={btnPrimary}>{busy ? "Searching…" : "Search flights"}</button>
        </form>
        {error && <p role="alert" className="mt-3 font-semibold text-danger">{error}</p>}

        {result && (
          <>
            {result.links?.length > 0 && (
              <section className="mt-6">
                <h3 className={h2}>Compare and book on</h3>
                <div className="mt-3 flex flex-wrap gap-2.5">
                  {result.links.map((l) => (
                    <a key={l.id} href={l.url} target="_blank" rel="noopener noreferrer" className={btnOutline}>{l.name}</a>
                  ))}
                </div>
                <p className="mt-2 text-sm text-ink-muted">Opens in a new tab with your airports, dates and {form.adults} traveler{form.adults === 1 ? "" : "s"} filled in.</p>
              </section>
            )}

            {months && (
              <section className={`${card} mt-8`}>
                <h3 className={h2}>Cheapest fare by month, {fromName} to {toName}</h3>
                <p className="mt-1 text-ink-muted">
                  Lowest recent round-trip price found per month, for one person. Gaps are months nobody searched yet.
                </p>
                <div className="mt-5 flex h-44 items-end gap-1 sm:gap-2">
                  {monthRow.map(([m, x]) => (
                    <div key={m} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5" title={x ? `${monthName(m, "long")}: from ${formatMoney(x.price, currency)}` : `${monthName(m, "long")}: no fares yet`}>
                      <span className="text-[10px] font-semibold text-ink-muted sm:text-xs">{x ? formatMoney(x.price, currency) : ""}</span>
                      <div
                        className={`w-full rounded-t-sm ${x ? (m === departMonth ? "bg-marigold" : "bg-lagoon") : "border border-dashed border-field-border"}`}
                        style={{ height: x ? `${Math.max(8, (x.price / maxPrice) * 70)}%` : "6%" }}
                      />
                      <span className={`text-[10px] sm:text-xs ${m === departMonth ? "font-bold text-ink" : "text-ink-muted"}`}>{monthName(m)}</span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            <section className="mt-8">
              {!result.configured ? (
                <p className="rounded-md bg-paper px-4 py-3.5 text-ink-muted">
                  Prices aren&apos;t connected yet, so use the booking sites above to see fares for these dates.
                </p>
              ) : result.error && !fares.length ? (
                <p className="rounded-md bg-marigold-tint px-4 py-3.5 text-marigold-ink">Fares aren&apos;t available right now. The booking sites above still work.</p>
              ) : !fares.length ? (
                <p className="rounded-md border-2 border-dashed border-field-border px-6 py-6 text-ink-muted">
                  No recent fares for this route. Try the booking sites above, or nearby dates.
                </p>
              ) : (
                <>
                  <div className="flex flex-wrap items-baseline justify-between gap-3">
                    <h3 className="text-xl font-bold">
                      {shown.length} fare{shown.length === 1 ? "" : "s"}
                      {!result.exact && departMonth ? ` (nothing for your exact days; cheapest in ${monthName(departMonth, "long")})` : ""}
                    </h3>
                    <p className="text-sm text-ink-muted">Recent prices for one adult. The final price is on the booking site.</p>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-3">
                    {[
                      ["stops", "Stops", [["any", "Any"], ["0", "Nonstop only"], ["1", "1 stop or fewer"]]],
                      ["leaves", "Leaves", LEAVES],
                      ["airline", "Airline", [["all", "All airlines"], ...airlines.map((a) => [a, a])]],
                      ["sort", "Sort by", SORTS],
                    ].map(([k, l, opts]) => (
                      <label key={k} className="flex items-center gap-2 text-sm font-semibold">
                        {l}
                        <select value={filters[k]} onChange={(e) => setFilters({ ...filters, [k]: e.target.value })} className={`${input} w-auto py-2 text-sm font-normal`}>
                          {opts.map(([v, t]) => (
                            <option key={v} value={v}>{t}</option>
                          ))}
                        </select>
                      </label>
                    ))}
                  </div>
                  {shown.length ? (
                    <ul className="mt-4 border-t border-line">
                      {shown.map((fare) => {
                        const tag = tags[fares.indexOf(fare)];
                        return (
                          <li key={`${fare.airline}${fare.flightNumber}${fare.departAt}${fare.price}`} className="flex flex-wrap items-center gap-4 border-b border-line py-4">
                            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-ink-surface font-bold text-[#F1F4F2]">{fare.airline}</span>
                            <div className="min-w-0 flex-1">
                              {tag && <p className="text-sm font-bold text-lagoon-deep">{tag}</p>}
                              <p className="font-semibold">
                                {dayOf(fare.departAt)}, {clockOf(fare.departAt)}
                                {fare.flightNumber ? `. ${fare.airline} ${fare.flightNumber}` : ""}
                              </p>
                              <p className="text-sm text-ink-muted">
                                {[stopsLabel(fare.transfers), durationLabel(fare.durationMin), fare.returnAt ? `back ${dayOf(fare.returnAt)}` : "one way"].filter(Boolean).join(", ")}
                              </p>
                            </div>
                            <p className="text-right">
                              <span className="block text-sm text-ink-muted">from</span>
                              <strong className="font-display text-3xl font-extrabold">{formatMoney(fare.price, fare.currency || currency)}</strong>
                            </p>
                            <a href={fare.url} target="_blank" rel="noopener noreferrer" className={btnInk}>View</a>
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <p className="mt-4 text-ink-muted">No fares match those filters.</p>
                  )}
                </>
              )}
            </section>
          </>
        )}
      </section>
    </PageShell>
  );
}

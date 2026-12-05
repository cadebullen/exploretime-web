"use client";

import { useEffect, useState } from "react";
import PageShell from "@/components/PageShell";
import { PlaceholderTag } from "@/components/Placeholder";
import { getTrips, getActiveTrip } from "@/lib/storage";
import { btnPrimary, card, h1, h2, input, label } from "@/lib/ui";

const short = (iso) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
const isoDate = (d) => new Date(d).toISOString().slice(0, 10);
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// The design's "Flights". Searching hands off to Google Flights with the
// trip filled in. Saved flights and fare history need a flight data source,
// so those are placeholders.
export default function FlightsPage() {
  const [trips, setTrips] = useState([]);
  const [form, setForm] = useState({ from: "", to: "", leave: "", back: "", pax: 1 });

  useEffect(() => {
    const list = getTrips().filter((t) => new Date(t.endDate) >= new Date());
    setTrips(list);
    const t = getActiveTrip() ?? list[0];
    if (t) {
      const day = 86400000;
      setForm((f) => ({
        ...f,
        to: t.destination.split(",")[0],
        leave: isoDate(new Date(t.startDate).getTime() - day),
        back: isoDate(new Date(t.endDate).getTime() + day),
      }));
    }
  }, []);

  const search = (e) => {
    e.preventDefault();
    const q = `Flights from ${form.from || "my city"} to ${form.to} on ${form.leave}${form.back ? ` returning ${form.back}` : ""} for ${form.pax} ${form.pax === 1 ? "adult" : "adults"}`;
    window.open(`https://www.google.com/travel/flights?q=${encodeURIComponent(q)}`, "_blank", "noopener");
  };

  const leaveMonth = form.leave ? new Date(form.leave).getMonth() : -1;

  return (
    <PageShell>
      <h1 className={h1}>Flights</h1>

      <section className="mt-8">
        <h2 className={h2}>Your flights</h2>
        <div className="mt-3 grid gap-4 md:grid-cols-2">
          {trips.length ? (
            trips.map((t) => (
              <div key={t.id} className={`${card} border-dashed`}>
                <p className="font-semibold">
                  {t.destination.split(",")[0]}, {short(t.startDate)} to {short(t.endDate)}
                </p>
                <p className="mt-1 text-ink-muted">No flights saved. [AIRLINE] [FLIGHT NO.], [TIMES] and [SEAT] will show here.</p>
                <a href="#search-h" onClick={() => setForm((f) => ({ ...f, to: t.destination.split(",")[0], leave: isoDate(new Date(t.startDate).getTime() - 86400000), back: isoDate(new Date(t.endDate).getTime() + 86400000) }))} className="mt-2 inline-block font-semibold text-link">
                  Search flights for {t.destination.split(",")[0]}
                </a>
              </div>
            ))
          ) : (
            <p className="text-ink-muted">No upcoming trips.</p>
          )}
        </div>
        <PlaceholderTag className="mt-3">Saving flights is coming later</PlaceholderTag>
      </section>

      <section className="mt-12">
        <h2 id="search-h" className="font-display text-[clamp(32px,4.5vw,40px)] font-extrabold leading-tight">
          Find flights{form.to ? ` to ${form.to}` : ""}
        </h2>
        <form onSubmit={search} className={`${card} mt-4 flex flex-wrap items-end gap-3.5`}>
          {[
            ["ffrom", "From", "from", "text", "Your city or airport"],
            ["fto", "To", "to", "text", "City or airport"],
            ["fdep", "Leave", "leave", "date"],
            ["fret", "Return", "back", "date"],
          ].map(([id, l, k, type, ph]) => (
            <div key={id} className="flex flex-[1_1_180px] flex-col gap-1.5">
              <label htmlFor={id} className={label}>{l}</label>
              <input id={id} type={type} value={form[k]} placeholder={ph} onChange={(e) => setForm({ ...form, [k]: e.target.value })} className={input} />
            </div>
          ))}
          <div className="flex w-28 flex-col gap-1.5">
            <label htmlFor="fpax" className={label}>Travelers</label>
            <input id="fpax" type="number" min={1} max={9} value={form.pax} onChange={(e) => setForm({ ...form, pax: Math.max(1, Number(e.target.value) || 1) })} className={input} />
          </div>
          <button type="submit" className={btnPrimary}>Search flights</button>
        </form>
        <p className="mt-2 text-sm text-ink-muted">Opens Google Flights in a new tab with these details.</p>

        <section className={`${card} mt-8 border-dashed`}>
          <PlaceholderTag className="mb-3" />
          <h3 className={h2}>Average round-trip price by month</h3>
          <p className="mt-1 text-ink-muted">Bars are placeholders until fare data is connected.</p>
          <div className="mt-5 flex h-40 items-end gap-1 sm:gap-2" aria-hidden="true">
            {MONTHS.map((m, i) => (
              <div key={m} className="flex min-w-0 flex-1 flex-col items-center gap-1.5">
                <div className={`w-full rounded-t-sm ${i === leaveMonth ? "bg-marigold" : "bg-line"}`} style={{ height: `${40 + ((i * 37) % 60)}%` }} />
                <span className="text-[10px] text-ink-muted sm:text-xs">{m}</span>
              </div>
            ))}
          </div>
        </section>
      </section>
    </PageShell>
  );
}

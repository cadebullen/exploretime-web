"use client";

import { cachedJson, TTL } from "@/lib/apiCache";
import { useEffect, useMemo, useRef, useState } from "react";
import TripShell from "@/components/TripShell";
import ReceiptPhoto from "@/components/ReceiptPhoto";
import { countryFor } from "@/lib/countries";
import { getTripData, saveTripData } from "@/lib/storage";
import { getHomeCurrency, formatMoney } from "@/lib/prefs";
import { allStops } from "@/lib/tripPlan";
import { estimateSpend } from "@/lib/dayExport";
import { getTravelers } from "@/lib/travelers";
import { makeConverter, balances } from "@/lib/budget";
import { btnPrimary, card, h1, h2, input, label } from "@/lib/ui";

// "37.50", "12.345" or "1200": the way someone would type it.
const asTyped = (n) => (Number.isInteger(n) ? String(n) : String(n).replace(/\.(\d)$/, ".$10"));

const CATEGORIES = ["Food and drink", "Activities", "Getting around", "Stays", "Shopping", "Other"];

// The design's trip budget: totals, spending by category, recent spending,
// add an expense, and settling up between travelers. Saved per trip.
function Budget({ trip, days }) {
  const local = countryFor(trip.destination)?.currency ?? "USD";
  const home = getHomeCurrency();
  const [data, setData] = useState(null);
  const [people, setPeople] = useState([]);
  const [rate, setRate] = useState(local === home ? 1 : null); // 1 local = rate home
  const [show, setShow] = useState(home);
  const [form, setForm] = useState({ amount: "", currency: local, category: CATEGORIES[0], what: "", paidBy: "you", split: true });
  const [budgetText, setBudgetText] = useState("");
  const [receipt, setReceipt] = useState(null); // what the last receipt photo said, until it's added
  const typed = useRef(false); // Amount was typed while the photo was being read
  const setAmount = (amount) => {
    typed.current = true;
    setForm((f) => ({ ...f, amount }));
    // Corrected, so there's nothing left to warn about.
    setReceipt((x) => x && { ...x, checked: true });
  };

  // Fills in the form from a receipt photo. It's only a suggestion: nothing is
  // saved until the person presses Add, and what they typed meanwhile stays.
  const fillFromReceipt = (found) => {
    const keep = typed.current;
    setReceipt({ ...found, checked: keep });
    setForm((f) => ({
      ...f,
      amount: keep || found.amount == null ? f.amount : asTyped(found.amount),
      currency: found.currency ?? f.currency,
      what: f.what.trim() ? f.what : (found.merchant ?? f.what),
    }));
  };

  // Load this trip's budget (again when the trip or home currency changes).
  const [loadedFor, setLoadedFor] = useState(null);
  if (loadedFor?.trip !== trip || loadedFor?.home !== home) {
    setLoadedFor({ trip, home });
    const d = getTripData(trip, "budget", { budget: null, budgetCurrency: home, expenses: [] });
    setData(d);
    setBudgetText(d.budget ? String(d.budget) : "");
    setPeople(getTravelers(trip).filter((p) => p.status !== "invited"));
  }

  useEffect(() => {
    if (local === home) return;
    cachedJson(`/api/currency?from=${local}&to=${home}`, { ttl: TTL.medium })
      .then((d) => d.rate && setRate(d.rate))
      .catch(() => {});
  }, [local, home]);

  const planned = useMemo(() => estimateSpend(allStops(trip).map((s) => s.stop)), [trip]);

  if (!data) return null;
  const save = (next) => {
    setData(next);
    saveTripData(trip, "budget", next);
  };

  const convert = makeConverter(local, home, rate);
  const inShow = (e) => convert(e.amount, e.currency, show) ?? 0;
  const spent = data.expenses.reduce((n, e) => n + inShow(e), 0);
  const budgetShown = data.budget ? convert(data.budget, data.budgetCurrency, show) : null;
  const byCat = CATEGORIES.map((c) => [c, data.expenses.filter((e) => e.category === c).reduce((n, e) => n + inShow(e), 0)]).filter(([, v]) => v > 0);
  const maxCat = Math.max(1, ...byCat.map(([, v]) => v));
  const nameOf = (id) => people.find((p) => p.id === id)?.name ?? "Someone";

  // Settling up: each shared expense is split equally between everyone.
  const owed = balances(data.expenses, people, inShow);

  // Other amounts on the receipt, to tap when the total was read wrong.
  const otherAmounts = (receipt?.choices ?? []).filter((c) => c.amount !== Number(form.amount));

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className={h1}>Budget</h1>
        {local !== home && (
          <div className="flex items-center gap-2" role="group" aria-label="Show amounts in">
            <span className="font-semibold">Show in</span>
            {[home, local].map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={show === c}
                onClick={() => setShow(c)}
                className={`min-h-11 rounded-full border px-4 font-bold ${show === c ? "border-ink-surface bg-ink-surface text-[#F1F4F2]" : "border-line bg-surface"}`}
              >
                {c}
              </button>
            ))}
          </div>
        )}
      </div>
      {local !== home && !rate && <p className="text-ink-muted">Getting the exchange rate…</p>}

      <section aria-label="Totals" className="grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-5">
        <div className={card}>
          <p className="text-ink-muted">Spent so far</p>
          <p className="font-display text-[clamp(36px,5.5vw,48px)] font-extrabold leading-tight">{formatMoney(spent, show)}</p>
          <p className="text-sm text-ink-muted">
            {data.expenses.length} expense{data.expenses.length === 1 ? "" : "s"}
          </p>
        </div>
        <div className={card}>
          <p className="text-ink-muted">Planned stops, rough estimate</p>
          <p className="font-display text-[clamp(36px,5.5vw,48px)] font-extrabold leading-tight">
            {planned.priced ? (planned.high === 0 ? "Free" : `$${planned.low}–$${planned.high}`) : "None yet"}
          </p>
          <p className="text-sm text-ink-muted">
            Per person, from Google price levels for {planned.priced} of {planned.priced + planned.unpriced} stops.
          </p>
        </div>
        <form
          className={card}
          onSubmit={(e) => {
            e.preventDefault();
            const n = Number(budgetText);
            save({ ...data, budget: n > 0 ? n : null, budgetCurrency: data.budget ? data.budgetCurrency : show });
          }}
        >
          <label htmlFor="bbudget" className="text-ink-muted">
            Your budget, in {data.budget ? data.budgetCurrency : show}
          </label>
          <div className="mt-1 flex gap-2">
            <input
              id="bbudget"
              inputMode="decimal"
              value={budgetText}
              onChange={(e) => setBudgetText(e.target.value.replace(/[^\d.]/g, ""))}
              placeholder="Set a budget"
              className={`${input} font-display text-[28px] font-extrabold`}
            />
            <button type="submit" className={btnPrimary}>
              Save
            </button>
          </div>
          {budgetShown != null && (
            <p className={`mt-2 text-sm font-semibold ${budgetShown - spent < 0 ? "text-marigold-ink" : "text-ink-muted"}`}>
              {formatMoney(Math.abs(budgetShown - spent), show)} {budgetShown - spent < 0 ? "over budget" : "left"}
            </p>
          )}
        </form>
      </section>

      <div className="flex flex-wrap items-start gap-8">
        <div className="min-w-0 flex-[999_1_520px] space-y-8">
          <section className={card}>
            <h2 className={h2}>By category</h2>
            {byCat.length ? (
              <ul className="mt-3 space-y-3">
                {byCat.map(([c, v]) => (
                  <li key={c}>
                    <div className="flex justify-between">
                      <span>{c}</span>
                      <strong>{formatMoney(v, show)}</strong>
                    </div>
                    <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-lagoon-tint" aria-hidden="true">
                      <div className="h-full bg-lagoon" style={{ width: `${(v / maxCat) * 100}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-ink-muted">Add an expense to see where the money goes.</p>
            )}
          </section>

          <section>
            <h2 className={h2}>Recent spending</h2>
            {data.expenses.length ? (
              <ul className="mt-3 border-t border-line">
                {[...data.expenses].reverse().map((e) => (
                  <li key={e.id} className="flex flex-wrap items-baseline justify-between gap-3 border-b border-line py-3">
                    <div>
                      <strong>{e.what || e.category}</strong>
                      <p className="text-sm text-ink-muted">
                        {e.category}. Paid by {nameOf(e.paidBy)}
                        {e.split && people.length > 1 ? ", split equally" : ""}.
                      </p>
                    </div>
                    <div className="flex items-baseline gap-4">
                      <strong>{formatMoney(e.amount, e.currency)}</strong>
                      <button
                        type="button"
                        onClick={() => save({ ...data, expenses: data.expenses.filter((x) => x.id !== e.id) })}
                        className="text-sm font-semibold text-danger underline"
                      >
                        Delete
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-ink-muted">Nothing spent yet.</p>
            )}
          </section>
        </div>

        <aside className="flex min-w-0 flex-[1_1_320px] flex-col gap-5">
          <form
            className={`${card} space-y-3.5`}
            onSubmit={(e) => {
              e.preventDefault();
              const amount = Number(form.amount);
              if (!(amount > 0)) return;
              save({ ...data, expenses: [...data.expenses, { ...form, amount, id: `exp:${Date.now()}`, at: new Date().toISOString() }] });
              setForm({ ...form, amount: "", what: "" });
              setReceipt(null);
            }}
          >
            <h2 className={h2}>Add an expense</h2>
            <ReceiptPhoto
              currencies={[...new Set([local, home])]}
              onStart={() => {
                typed.current = false;
                setReceipt(null);
              }}
              onRead={fillFromReceipt}
            />
            <div className="flex gap-2">
              <div className="flex flex-1 flex-col gap-1.5">
                <label htmlFor="eamt" className={label}>Amount</label>
                <input id="eamt" inputMode="decimal" value={form.amount} aria-describedby={receipt ? "ereceipt" : undefined} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))} placeholder="0.00" className={input} />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="ecur" className={label}>Currency</label>
                <select id="ecur" value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })} className={input}>
                  {[...new Set([local, home])].map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </div>
            </div>
            <div id="ereceipt" role="status" className={receipt ? "space-y-1 text-sm" : "sr-only"}>
              {receipt && !receipt.checked && (
                <p className={receipt.sure ? "text-ink-muted" : "font-semibold text-marigold-ink"}>
                  {receipt.amount == null ? "Couldn't find a total. Type the amount." : receipt.sure ? "Filled in from your receipt. Change anything that's wrong." : "Check this amount."}
                </p>
              )}
              {receipt?.otherCurrency && (
                <p className="font-semibold text-marigold-ink">
                  This receipt looks like it&apos;s in {receipt.otherCurrency}. Enter the amount in {[...new Set([local, home])].join(" or ")}.
                </p>
              )}
            </div>
            {otherAmounts.length > 0 && (
              <div role="group" aria-label="Other numbers on the receipt" className="flex flex-wrap gap-2">
                {otherAmounts.map((c) => (
                  <button key={c.amount} type="button" onClick={() => setAmount(asTyped(c.amount))} className="min-h-11 rounded-full border border-line bg-surface px-3.5 text-sm font-semibold hover:border-ink">
                    {c.label ? `${c.label} ` : ""}{asTyped(c.amount)}
                  </button>
                ))}
              </div>
            )}
            <div className="flex flex-col gap-1.5">
              <label htmlFor="ewhat" className={label}>What for (optional)</label>
              <input id="ewhat" value={form.what} onChange={(e) => setForm({ ...form, what: e.target.value })} placeholder="e.g. Lunch at the market" className={input} />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="ecat" className={label}>Category</label>
              <select id="ecat" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className={input}>
                {CATEGORIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </div>
            {people.length > 1 && (
              <>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="ewho" className={label}>Paid by</label>
                  <select id="ewho" value={form.paidBy} onChange={(e) => setForm({ ...form, paidBy: e.target.value })} className={input}>
                    {people.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                </div>
                <label className="flex items-center gap-2.5">
                  <input type="checkbox" checked={form.split} onChange={(e) => setForm({ ...form, split: e.target.checked })} className="h-5 w-5 accent-[var(--lagoon)]" />
                  Split equally with everyone on the trip
                </label>
              </>
            )}
            <button type="submit" className={`${btnPrimary} w-full`}>
              Add expense
            </button>
          </form>

          {people.length > 1 && (
            <div className={card}>
              <h2 className={h2}>Settling up</h2>
              <ul className="mt-2">
                {people.map((p) => (
                  <li key={p.id} className="flex justify-between border-b border-line py-2.5 last:border-0">
                    <span>{p.name}</span>
                    <strong className={owed[p.id] < -0.005 ? "text-marigold-ink" : ""}>
                      {Math.abs(owed[p.id]) < 0.005
                        ? "Even"
                        : owed[p.id] > 0
                          ? `Gets back ${formatMoney(owed[p.id], show)}`
                          : `Owes ${formatMoney(-owed[p.id], show)}`}
                    </strong>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

export default function BudgetPage() {
  return (
    <TripShell
      section="budget"
      subtitle={({ trip, days }) => {
        const n = getTravelers(trip).filter((p) => p.status !== "invited").length;
        return `Budget for ${n === 1 ? "you" : `${n} travelers`}, ${days.length} day${days.length === 1 ? "" : "s"}.`;
      }}
    >
      {(data) => <Budget {...data} />}
    </TripShell>
  );
}

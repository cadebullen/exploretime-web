"use client";

import { useKeyed } from "@/lib/useClient";
import { cachedJson, TTL } from "@/lib/apiCache";
import { useEffect, useState } from "react";
import { getCurrencyForCity } from "@/lib/utils";
import { countryFor, currencyName, CURRENCY_CODES } from "@/lib/countries";
import { getHomeCurrency } from "@/lib/prefs";

// Currency converter from the design: amount and "from" currency, converted
// into the destination's currency (which can be changed).
export default function CurrencyCard({ destination, defaultFrom = null, onRate }) {
  const local = getCurrencyForCity(destination);
  const country = countryFor(destination);
  const [from, setFrom] = useState(() => defaultFrom ?? getHomeCurrency());
  const [to, setTo] = useState(local);
  const [amount, setAmount] = useState("50");
  // A different destination resets "to" to its currency.
  const [forDestination, setForDestination] = useState(destination);
  if (destination !== forDestination) {
    setForDestination(destination);
    setTo(local);
  }

  const pair = from && to && from !== to ? `${from}|${to}` : null;
  const [result_, setFor] = useKeyed(pair, null); // { rate } | { failed: true } | null while loading
  const rate = result_?.rate ?? null;
  const failed = Boolean(result_?.failed);
  const loading = Boolean(pair) && result_ === null;

  useEffect(() => {
    if (!pair) {
      onRate?.(null);
      return;
    }
    let cancelled = false;
    cachedJson(`/api/currency?from=${from}&to=${to}`, { ttl: TTL.medium })
      .then((d) => {
        if (cancelled) return;
        if (d.rate) {
          setFor(pair, { rate: d.rate });
          onRate?.({ from, to, rate: d.rate });
        } else setFor(pair, { failed: true });
      })
      .catch(() => !cancelled && setFor(pair, { failed: true }));
    return () => {
      cancelled = true;
    };
    // onRate is a notification only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pair]);

  const field = "rounded-sm border border-field-border bg-surface px-3 py-2.5 text-base text-ink";
  const result =
    rate && amount ? (parseFloat(amount) * rate).toLocaleString("en-US", { maximumFractionDigits: 2 }) : null;

  return (
    <form
      aria-label="Currency converter"
      onSubmit={(e) => e.preventDefault()}
      className="flex flex-col gap-2.5 rounded-md border border-line bg-surface p-[22px]"
    >
      <h2 className="text-lg font-bold">Currency</h2>
      <label htmlFor="cur-from" className="text-sm font-semibold">
        Convert from
      </label>
      <div className="flex gap-2">
        <input
          aria-label="Amount to convert"
          type="number"
          min="0"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          className={`${field} w-24`}
        />
        <select id="cur-from" value={from} onChange={(e) => setFrom(e.target.value)} className={`${field} min-w-0 flex-1`}>
          {CURRENCY_CODES.map((c) => (
            <option key={c} value={c}>
              {c}, {currencyName(c)}
            </option>
          ))}
        </select>
      </div>
      <label htmlFor="cur-to" className="text-sm font-semibold">
        Into
      </label>
      <select id="cur-to" value={to ?? ""} onChange={(e) => setTo(e.target.value)} className={field}>
        {!to && <option value="">Choose…</option>}
        {CURRENCY_CODES.map((c) => (
          <option key={c} value={c}>
            {c}, {currencyName(c)}
          </option>
        ))}
      </select>
      <div className="mt-1">
        {to && from === to ? (
          <p className="text-ink-muted">
            {country?.currency === to
              ? `The local currency is the ${currencyName(to)}, the same as yours.`
              : "Pick two different currencies."}
          </p>
        ) : !to ? (
          <p className="text-ink-muted">Pick the currency to convert into.</p>
        ) : loading ? (
          <p className="text-ink-muted">Getting today&apos;s rate…</p>
        ) : result !== null ? (
          <p className="flex items-baseline justify-between">
            <span className="text-ink-muted">Equals</span>
            <strong className="font-display text-[32px] font-extrabold text-link">
              {result} {to}
            </strong>
          </p>
        ) : failed ? (
          <p className="text-ink-muted">The rate isn&apos;t available right now.</p>
        ) : null}
      </div>
      {rate && to && from !== to && (
        <div className="mt-2 border-t border-line pt-3">
          <p className="text-sm font-semibold">Quick reference</p>
          <dl className="mt-1.5 grid grid-cols-2 gap-x-4 text-sm">
            {[1, 10, 50, 100, 500, 1000].map((n) => (
              <div key={n} className="flex justify-between gap-2 border-b border-line py-1.5">
                <dt className="text-ink-muted">
                  {n.toLocaleString("en-US")} {from}
                </dt>
                <dd className="font-semibold">{(n * rate).toLocaleString("en-US", { maximumFractionDigits: n * rate < 10 ? 2 : 0 })}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-2 text-xs text-ink-muted">In {to}, at today&apos;s rate.</p>
        </div>
      )}
    </form>
  );
}

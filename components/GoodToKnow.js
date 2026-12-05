"use client";

import { countryFor, currencyName } from "@/lib/countries";

// Practical facts for the destination's country, plus local time when the
// time zone is known. variant "ink" is the design's dark panel; "surface"
// is a regular card.
export function localTimeFor(timezone) {
  if (!timezone) return null;
  try {
    const now = new Date();
    const fmt = (opts) => now.toLocaleString("en-US", { timeZone: timezone, ...opts });
    const there = new Date(fmt({}));
    const here = new Date(now.toLocaleString("en-US"));
    const hours = Math.round(((there - here) / 3600000) * 2) / 2;
    return {
      now: fmt({ hour: "numeric", minute: "2-digit" }),
      diff:
        hours === 0
          ? "Same time as you"
          : `${Math.abs(hours)} hour${Math.abs(hours) === 1 ? "" : "s"} ${hours > 0 ? "ahead of" : "behind"} you`,
    };
  } catch {
    return null;
  }
}

export default function GoodToKnow({ destination, timezone = null, variant = "surface" }) {
  const country = countryFor(destination);
  const time = localTimeFor(timezone);
  const ink = variant === "ink";
  const rows = [
    time && ["Time", <>{time.now} there<span className={`block text-[13px] font-normal ${ink ? "text-[#C7D2DD]" : "text-ink-muted"}`}>{time.diff}</span></>],
    country && ["Currency", `${currencyName(country.currency)} (${country.currency})`],
    country && ["Language", country.languages],
    country && ["Plugs", `Type ${country.plugs}, ${country.voltage}`],
    country && ["Tipping", country.tipping],
    country && ["Emergency", country.emergency],
    country && ["Driving", `On the ${country.drives}`],
  ].filter(Boolean);

  return (
    <div
      className={
        ink
          ? "rounded-md bg-ink-surface p-[22px] text-[#F1F4F2]"
          : "rounded-md border border-line bg-surface p-6"
      }
    >
      <h2 className="mb-2.5 text-lg font-bold">
        Good to know: {country?.name ?? destination.split(",")[0]}
      </h2>
      {rows.length ? (
        <dl>
          {rows.map(([label, value]) => (
            <div
              key={label}
              className={`flex justify-between gap-3 border-t py-2 ${ink ? "border-[#2B3E5C]" : "border-line-strong"}`}
            >
              <dt className={ink ? "text-[#C7D2DD]" : "text-ink-muted"}>{label}</dt>
              <dd className="text-right font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className={ink ? "text-[#C7D2DD]" : "text-ink-muted"}>
          No details for this country yet.
        </p>
      )}
      {!country && rows.length > 0 && (
        <p className={`mt-2 text-sm ${ink ? "text-[#C7D2DD]" : "text-ink-muted"}`}>
          No other details for this country yet.
        </p>
      )}
    </div>
  );
}

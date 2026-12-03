"use client";

import { formatTemp, useTempUnit } from "@/lib/units";

// One day of the itinerary on the home page: what's planned, the weather,
// and anything that needs a look.
//   plan: places planned for the day (in plan order)
//   weather: { icon, condition, max, min, kind } or null
//   closedCount: planned places that are closed that day
export default function DayCard({ day, plan = [], weather = null, closedCount = 0, onClick }) {
  const [unit] = useTempUnit();
  const dateLabel = day.date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
  const weekday = day.date.toLocaleDateString("en-US", { weekday: "short" });
  const shown = plan.slice(0, 3);
  const more = plan.length - shown.length;

  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full text-left rounded-xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.07] hover:border-white/20 transition-all cursor-pointer group p-4 flex flex-col gap-2"
      aria-label={`Open ${day.label}, ${weekday} ${dateLabel}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-white/45">
          {weekday} {dateLabel}
        </span>
        {weather && weather.kind !== "none" && (
          <span
            className="text-xs text-white/60 whitespace-nowrap"
            title={`${weather.condition}${weather.kind === "typical" ? " (typical for this date)" : ""}`}
          >
            {weather.icon} {formatTemp(weather.max, unit)}
            <span className="text-white/35"> {formatTemp(weather.min, unit)}</span>
          </span>
        )}
      </div>
      <p className="text-sm font-bold text-white">{day.label}</p>

      {plan.length > 0 ? (
        <ul className="space-y-0.5 text-xs text-white/60">
          {shown.map((p) => (
            <li key={p.id} className="truncate">
              · {p.name}
            </li>
          ))}
          {more > 0 && <li className="text-white/35">+ {more} more</li>}
        </ul>
      ) : null}

      <div className="mt-auto pt-2 border-t border-white/[0.06] flex items-center justify-between gap-2 text-[11px]">
        {plan.length > 0 ? (
          <span className="text-white/45">
            {plan.length} stop{plan.length === 1 ? "" : "s"}
          </span>
        ) : (
          <span className="font-semibold text-[#FFC48A] group-hover:text-[#FF9F43]">
            Plan this day →
          </span>
        )}
        {closedCount > 0 && (
          <span className="text-[#FFC48A]" title="Some planned places are closed that day">
            {closedCount} closed
          </span>
        )}
      </div>
    </button>
  );
}

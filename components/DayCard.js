"use client";

import WeatherIcon from "@/components/WeatherIcon";
import { formatTemp, useTempUnit } from "@/lib/units";

// One day of the trip on the home page: what's planned, the weather, and any
// planned places that are closed that day.
//   plan: places planned for the day (in plan order)
//   weather: { condition, max, min, kind } or null
//   closedCount: planned places that are closed that day
export default function DayCard({ day, plan = [], weather = null, closedCount = 0, onClick }) {
  const [unit] = useTempUnit();
  const label = day.date.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
  const shown = plan.slice(0, 3);
  const more = plan.length - shown.length;

  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full flex-col gap-2 rounded-md border border-line bg-surface p-4 text-left transition-colors hover:border-field-border"
      aria-label={`Open ${day.label}, ${label}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm text-ink-muted">{label}</span>
        {weather && weather.kind !== "none" && (
          <span
            className="flex items-center gap-1.5 whitespace-nowrap text-sm"
            title={`${weather.condition}${weather.kind === "typical" ? ", typical for this date" : ""}`}
          >
            <WeatherIcon condition={weather.condition} size={18} />
            <strong>{formatTemp(weather.max, unit)}</strong>
            <span className="text-ink-muted">{formatTemp(weather.min, unit)}</span>
          </span>
        )}
      </div>
      <p className="font-display text-2xl font-extrabold leading-none">{day.label}</p>

      {plan.length > 0 ? (
        <ul className="space-y-0.5 text-sm">
          {shown.map((p) => (
            <li key={p.id} className="truncate">
              {p.name}
            </li>
          ))}
          {more > 0 && <li className="text-ink-muted">and {more} more</li>}
        </ul>
      ) : (
        <p className="text-sm text-ink-muted">This day is wide open.</p>
      )}

      <div className="mt-auto flex items-center justify-between gap-2 border-t border-line pt-2 text-sm">
        {plan.length > 0 ? (
          <span className="text-ink-muted">
            {plan.length} stop{plan.length === 1 ? "" : "s"}
          </span>
        ) : (
          <span className="font-semibold text-link underline">Get ideas for this day</span>
        )}
        {closedCount > 0 && (
          <span className="rounded-full bg-marigold-tint px-2.5 py-0.5 text-xs font-bold text-marigold-ink">
            {closedCount} closed that day
          </span>
        )}
      </div>
    </button>
  );
}

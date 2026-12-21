"use client";

import { useState } from "react";
import { formatTemp, useTempUnit } from "@/lib/units";
import { useCityPhoto } from "@/lib/useCityPhoto";

// A trip on the home page: a photo of the city tinted with the card's color
// (or the solid color while it loads), dates and length on top, the city in
// big display type, and Open plan / Edit. Clicking the card shows that
// trip's details below.
const COLORS = [
  { bg: "#0B6E6E", fg: "#F1F4F2", btnBg: "#F1F4F2", btnFg: "#0B6E6E", edge: "#9CCFCB" },
  { bg: "#132238", fg: "#F1F4F2", btnBg: "#F1F4F2", btnFg: "#132238", edge: "#6B7C93" },
  { bg: "#F0B429", fg: "#132238", btnBg: "#132238", btnFg: "#F0B429", edge: "#132238" },
  { bg: "#2B4A6B", fg: "#F1F4F2", btnBg: "#F1F4F2", btnFg: "#2B4A6B", edge: "#8FA5C0" },
];
const PAST = { bg: "#8E3B55", fg: "#F1F4F2", btnBg: "#F1F4F2", btnFg: "#8E3B55", edge: "#D9A3B4" };

function dateRange(start, end) {
  const s = new Date(start);
  const e = new Date(end);
  const sameYear = s.getFullYear() === e.getFullYear();
  const sameMonth = sameYear && s.getMonth() === e.getMonth();
  const month = (d) => d.toLocaleDateString("en-US", { month: "short" });
  if (sameMonth) return `${month(s)} ${s.getDate()} – ${e.getDate()}, ${e.getFullYear()}`;
  if (sameYear) return `${month(s)} ${s.getDate()} – ${month(e)} ${e.getDate()}, ${e.getFullYear()}`;
  return `${month(s)} ${s.getDate()}, ${s.getFullYear()} – ${month(e)} ${e.getDate()}, ${e.getFullYear()}`;
}

// Font size that keeps the city's longest word on one line in the card.
function citySize(city) {
  const longest = Math.max(...city.split(/\s+/).map((w) => w.length), 1);
  return Math.max(48, Math.min(116, Math.floor(272 / (0.52 * longest))));
}

export default function HomeTripCard({
  trip,
  index,
  past = false,
  selected = false,
  country = null,
  weather = null, // { kind, condition, max } for the first day
  onSelect,
  onOpen,
  onEdit,
  onRate = null, // past trips: open the rating page
  shared = null, // "Can view" / "Can suggest" / "Can edit" for trips shared with you
}) {
  const [unit] = useTempUnit();
  const photo = useCityPhoto(trip.placeId, 640);
  const [photoOk, setPhotoOk] = useState(true);
  const c = past ? PAST : COLORS[index % COLORS.length];
  const parts = trip.destination.split(",").map((s) => s.trim());
  const city = parts[0];
  const where = country?.name ?? parts[parts.length - 1];
  const days =
    Math.round((new Date(trip.endDate) - new Date(trip.startDate)) / 86400000) + 1;

  let line = where;
  if (past) line = `${where}, past trip`;
  else if (weather && weather.kind !== "none" && weather.max !== null) {
    const temp = formatTemp(weather.max, unit, true);
    const cond = weather.condition?.toLowerCase();
    line =
      weather.kind === "typical"
        ? `${where}, usually ${temp} and ${cond}`
        : `${where}, ${temp} and ${cond}`;
  }

  return (
    <article
      role="listitem"
      onClick={onSelect}
      className={`relative isolate flex h-[420px] w-[320px] shrink-0 cursor-pointer snap-start flex-col justify-between overflow-hidden rounded-md p-6 ${
        selected ? "outline outline-[3px] outline-offset-[3px] outline-marigold" : ""
      }`}
      style={{ background: c.bg, color: c.fg }}
      aria-current={selected ? "true" : undefined}
    >
      {photo && photoOk && (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={photo} alt="" loading="lazy" onError={() => setPhotoOk(false)} className="absolute inset-0 -z-10 h-full w-full object-cover" />
          {/* Tint in the card's color so the text stays readable. */}
          <span aria-hidden="true" className="absolute inset-0 -z-10" style={{ background: `linear-gradient(180deg, ${c.bg}E6 0%, ${c.bg}66 32%, ${c.bg}80 55%, ${c.bg}F2 100%)` }} />
        </>
      )}
      <div className="flex justify-between text-[15px] font-medium">
        <span>
          {dateRange(trip.startDate, trip.endDate)}
          {shared && <span className="mt-1 block text-[13px] font-semibold opacity-90">Shared with you, {shared.toLowerCase()}</span>}
        </span>
        <span>
          {days} day{days === 1 ? "" : "s"}
        </span>
      </div>
      <div>
        <h2
          className="m-0 font-display font-black uppercase"
          style={{ fontSize: citySize(city), lineHeight: 0.82 }}
        >
          {city}
        </h2>
        <p className="mt-2.5 text-[17px]">{line}</p>
      </div>
      <div className="flex gap-2.5">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpen();
          }}
          className="flex-1 rounded-full p-3 text-center font-bold"
          style={{ background: c.btnBg, color: c.btnFg }}
        >
          Open plan
        </button>
        {((past && onRate) || onEdit) && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            if (past && onRate) onRate();
            else onEdit();
          }}
          className="rounded-full px-[18px] py-[11px] font-semibold"
          style={{ border: `1px solid ${c.edge}`, color: c.fg }}
        >
          {past && onRate ? "Rate trip" : "Edit"}
        </button>
        )}
      </div>
    </article>
  );
}

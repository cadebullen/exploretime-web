"use client";

import { useState } from "react";
import {
  BLOCKS,
  orderPlan,
  movePlace,
  dropPlace,
  canMove,
} from "@/lib/planOrder";
import { TIME_RANGE_LABELS, formatClock } from "@/lib/openingHours";
import { DURATION_OPTIONS, formatDuration, visitMinutes } from "@/lib/timeline";
import { formatTemp, useTempUnit } from "@/lib/units";

// The places planned for one day, grouped by time of day. Reorder by dragging
// (also between times of day) or with the up/down buttons.
export default function DayPlan({
  plan,
  onChange,
  onRemove,
  selectedId = null,
  onSelect = () => {},
  legsByFromId = {},
  times = {}, // id -> { arrive, leave, overruns }
  issues = {}, // id -> warning text
  onDurationChange = () => {},
  blockWeather = null,
  onLegModeChange = () => {},
  defaultMode = "BEST",
  onUpdate = () => {}, // (id, patch)
  tripDays = [],
  dayNumber = 1,
  onMoveToDay = () => {},
}) {
  const [openDetails, setOpenDetails] = useState(null); // place id
  const [unit] = useTempUnit();
  const [draggingId, setDraggingId] = useState(null);
  const [dropTarget, setDropTarget] = useState(null); // "block:Morning" or a place id

  const ordered = orderPlan(plan);
  const numberOf = (id) => ordered.findIndex((p) => p.id === id) + 1;



  const endDrag = () => {
    setDraggingId(null);
    setDropTarget(null);
  };

  const handleDrop = (block, beforeId) => {
    if (draggingId) onChange(dropPlace(ordered, draggingId, block, beforeId));
    endDrag();
  };

  // While dragging, every time of day is shown so places can be dropped into
  // an empty one.
  const blocks = BLOCKS;

  const iconButton =
    "flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-ink-muted hover:bg-paper hover:text-ink disabled:opacity-25 disabled:hover:bg-transparent";

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      {blocks.map((block) => {
        const items = ordered.filter((p) => p.timeBlock === block);
        const blockKey = `block:${block}`;
        return (
          <div
            key={block}
            onDragOver={(e) => {
              if (!draggingId) return;
              e.preventDefault();
              if (dropTarget !== blockKey && !items.some((p) => p.id === dropTarget)) {
                setDropTarget(blockKey);
              }
            }}
            onDrop={(e) => {
              e.preventDefault();
              handleDrop(block, null);
            }}
            className={`flex flex-col rounded-2xl border p-3 transition-colors ${
              dropTarget === blockKey
                ? "border-lagoon bg-lagoon-tint"
                : "border-line bg-surface"
            }`}
          >
            <div className="mb-3 px-1 flex items-baseline justify-between gap-2">
              <h3 className="text-lg font-bold">
                {block}
                <span className="ml-2 text-sm font-normal text-ink-muted">
                  {TIME_RANGE_LABELS[block]}
                </span>
              </h3>
              {blockWeather?.[block] && (
                <span
                  className="whitespace-nowrap text-sm text-ink-muted"
                  title={blockWeather[block].condition}
                >
                  {blockWeather[block].icon} {formatTemp(blockWeather[block].temp, unit)}
                  {blockWeather[block].rainChance >= 20 &&
                    ` · ${blockWeather[block].rainChance}% rain`}
                </span>
              )}
            </div>
            <ul className="flex-1">
              {items.length === 0 && (
                <li className="flex min-h-20 items-center justify-center rounded-md border-2 border-dashed border-field-border px-3 text-center text-sm text-ink-muted">
                  {draggingId
                    ? "Drop here"
                    : `Nothing planned for the ${block.toLowerCase()}`}
                </li>
              )}
              {items.map((p) => (
                <li
                  key={p.id}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData("text/plain", p.id);
                    setDraggingId(p.id);
                  }}
                  onDragEnd={endDrag}
                  onDragOver={(e) => {
                    if (!draggingId) return;
                    e.preventDefault();
                    e.stopPropagation();
                    if (dropTarget !== p.id) setDropTarget(p.id);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    handleDrop(block, p.id);
                  }}
                  className={`border-b px-1 py-3 transition-colors last:border-b-0 ${
                    draggingId === p.id
                      ? "opacity-40 border-line"
                      : dropTarget === p.id
                        ? "border-line shadow-[0_-3px_0_0_var(--marigold)]"
                        : selectedId === p.id
                          ? "border-line bg-lagoon-tint"
                          : "border-line"
                  }`}
                >
                  {/* Name row */}
                  <div className="flex items-center gap-2">
                    <span
                      className="cursor-grab select-none text-ink-muted hover:text-ink active:cursor-grabbing"
                      title="Drag to reorder"
                      aria-hidden="true"
                    >
                      ⋮⋮
                    </span>
                    <span
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                        selectedId === p.id
                          ? "bg-marigold text-[#132238]"
                          : "bg-ink-surface text-[#F1F4F2]"
                      }`}
                    >
                      {numberOf(p.id)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onSelect(selectedId === p.id ? null : p.id)}
                      className="min-w-0 flex-1 truncate text-left text-base font-bold hover:underline"
                      title={`${p.name} (show on map)`}
                    >
                      {p.name}
                    </button>
                    <button
                      type="button"
                      onClick={() => onChange(movePlace(ordered, p.id, -1))}
                      disabled={!canMove(ordered, p.id, -1)}
                      aria-label={`Move ${p.name} earlier`}
                      title="Move earlier"
                      className={iconButton}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      onClick={() => onChange(movePlace(ordered, p.id, 1))}
                      disabled={!canMove(ordered, p.id, 1)}
                      aria-label={`Move ${p.name} later`}
                      title="Move later"
                      className={iconButton}
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      onClick={() => setOpenDetails(openDetails === p.id ? null : p.id)}
                      aria-expanded={openDetails === p.id}
                      aria-label={`Details for ${p.name}`}
                      title="Time, note, move to another day"
                      className={`${iconButton} ${openDetails === p.id || p.note || Number.isFinite(p.fixedTime) ? "text-marigold-ink" : ""}`}
                    >
                      ⋯
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemove(p)}
                      aria-label={`Remove ${p.name}`}
                      title="Remove"
                      className={iconButton}
                    >
                      ✕
                    </button>
                  </div>

                  {p.note && openDetails !== p.id && (
                    <p className="mt-1 line-clamp-2 pl-[3.25rem] text-sm italic text-ink-muted">
                      {p.note}
                    </p>
                  )}

                  {openDetails === p.id && (
                    <StopDetails
                      place={p}
                      onUpdate={(patch) => onUpdate(p.id, patch)}
                      tripDays={tripDays.filter((d) => d.n !== dayNumber)}
                      onMoveToDay={(n, copy) => {
                        setOpenDetails(null);
                        onMoveToDay(p, n, copy);
                      }}
                    />
                  )}

                  {/* Time, visit length, links */}
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 pl-[3.25rem] text-sm">
                    {times[p.id] && (
                      <span className={`font-bold ${times[p.id].overruns ? "text-marigold-ink" : ""}`}>
                        {Number.isFinite(p.fixedTime) ? "📌 " : "~"}
                        {formatClock(times[p.id].arrive)} – {formatClock(times[p.id].leave)}
                      </span>
                    )}
                    <select
                      value={visitMinutes(p)}
                      onChange={(e) => onDurationChange(p.id, Number(e.target.value))}
                      aria-label={`Time to spend at ${p.name}`}
                      className="rounded-sm border border-field-border bg-surface px-1.5 py-1 text-sm text-ink"
                    >
                      {[...new Set([...DURATION_OPTIONS, visitMinutes(p)])]
                        .sort((a, b) => a - b)
                        .map((m) => (
                          <option key={m} value={m}>
                            {formatDuration(m)}
                          </option>
                        ))}
                    </select>
                    {p.mapsUrl && (
                      <a
                        href={p.mapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-link underline hover:text-ink"
                      >
                        Map
                      </a>
                    )}
                    {p.website && (
                      <a
                        href={p.website}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-link underline hover:text-ink"
                      >
                        {p.category === "Food" && p.reservable ? "Book / website" : "Website"}
                      </a>
                    )}
                    {p.category === "Food" && p.phoneIntl && (
                      <a
                        href={`tel:${p.phoneIntl.replace(/\s+/g, "")}`}
                        className="font-semibold text-link underline hover:text-ink"
                      >
                        Call
                      </a>
                    )}
                    {p.category === "Food" && p.reservable && (
                      <span className="rounded-full bg-marigold-tint px-2.5 py-0.5 font-bold text-marigold-ink">Takes reservations</span>
                    )}
                  </div>

                  {!issues[p.id] && times[p.id]?.waitedFor > 0 && (
                    <p className="mt-1 pl-[3.25rem] text-sm text-ink-muted">
                      Opens at {formatClock(times[p.id].arrive)}, so the plan has
                      you arrive then.
                    </p>
                  )}
                  {issues[p.id] && (
                    <p className="mt-1 pl-[3.25rem] text-sm font-semibold text-marigold-ink">
                      {issues[p.id]}
                    </p>
                  )}
                  {legsByFromId[p.id] ? (
                    <div className="mt-1 flex items-center gap-2 pl-[3.25rem] text-sm">
                      <span
                        className={`min-w-0 truncate ${
                          legsByFromId[p.id].far ? "text-marigold-ink" : "text-ink-muted"
                        }`}
                        title={legsByFromId[p.id].label}
                      >
                        Next: {legsByFromId[p.id].label}
                        {legsByFromId[p.id].far ? " (far)" : ""}
                      </span>
                      <select
                        value={legsByFromId[p.id].chosen ?? ""}
                        onChange={(e) => onLegModeChange(p.id, e.target.value || null)}
                        aria-label={`How to get from ${p.name} to the next stop`}
                        className="shrink-0 rounded-sm border border-field-border bg-surface px-1.5 py-1 text-sm text-ink"
                      >
                        <option value="">
                          {{ BEST: "Best", WALK: "Walk", TRANSIT: "Transit", DRIVE: "Drive" }[defaultMode]}
                        </option>
                        {[
                          ["BEST", "Best"],
                          ["WALK", "Walk"],
                          ["TRANSIT", "Transit"],
                          ["DRIVE", "Drive"],
                        ]
                          .filter(([v]) => v !== defaultMode)
                          .map(([v, label]) => (
                            <option key={v} value={v}>
                              {label}
                            </option>
                          ))}
                      </select>
                    </div>
                  ) : (
                    <p className="mt-1 truncate pl-[3.25rem] text-sm text-ink-muted">
                      {p.address}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

// Per-stop options: fixed time, note, move or copy to another day.
function StopDetails({ place, onUpdate, tripDays, onMoveToDay }) {
  const [note, setNote] = useState(place.note ?? "");
  const [target, setTarget] = useState("");
  // 5:00 AM to 1:45 AM, every 15 minutes
  const timeOptions = Array.from({ length: (26 * 60 - 5 * 60) / 15 }, (_, i) => 5 * 60 + i * 15);

  return (
    <div className="ml-[3.25rem] mt-2 space-y-3 rounded-md border border-line bg-paper p-3 text-sm">
      <label className="flex flex-wrap items-center gap-2 font-semibold">
        Time
        <select
          value={Number.isFinite(place.fixedTime) ? place.fixedTime : ""}
          onChange={(e) =>
            onUpdate({ fixedTime: e.target.value === "" ? null : Number(e.target.value) })
          }
          className="rounded-sm border border-field-border bg-surface px-1.5 py-1 text-sm text-ink font-normal"
        >
          <option value="">Flexible</option>
          {timeOptions.map((m) => (
            <option key={m} value={m}>
              {formatClock(m)}
            </option>
          ))}
        </select>
        <span className="font-normal text-ink-muted">for bookings, tours, reservations</span>
      </label>

      <label className="block font-semibold">
        Note
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          onBlur={() => note !== (place.note ?? "") && onUpdate({ note: note.trim() || null })}
          rows={2}
          maxLength={500}
          placeholder="Confirmation number, what to order, who you're meeting…"
          className="mt-1 w-full rounded-sm border border-field-border bg-surface px-3 py-2 text-sm font-normal text-ink placeholder-ink-muted"
        />
      </label>

      {tripDays.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            aria-label="Another day of the trip"
            className="rounded-sm border border-field-border bg-surface px-1.5 py-1 text-sm text-ink font-normal"
          >
            <option value="">Choose a day…</option>
            {tripDays.map((d) => (
              <option key={d.n} value={d.n}>
                {d.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={!target}
            onClick={() => onMoveToDay(Number(target), false)}
            className="min-h-9 rounded-full border border-link px-3 font-semibold text-link hover:bg-lagoon-tint disabled:opacity-40"
          >
            Move there
          </button>
          <button
            type="button"
            disabled={!target}
            onClick={() => onMoveToDay(Number(target), true)}
            className="min-h-9 rounded-full border border-link px-3 font-semibold text-link hover:bg-lagoon-tint disabled:opacity-40"
          >
            Copy there
          </button>
        </div>
      )}
    </div>
  );
}

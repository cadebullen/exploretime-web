"use client";

import { useEffect, useState } from "react";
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
import WeatherIcon from "@/components/WeatherIcon";

// The places planned for one day as one list (the design's day plan), with a
// slim heading for each time of day. Reorder by dragging (also between times
// of day) or from each stop's options menu.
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
  reserveHref = null, // (place) => booking page link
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

  const [menuFor, setMenuFor] = useState(null); // place id with its options menu open
  useEffect(() => {
    if (!menuFor) return;
    const onKey = (e) => e.key === "Escape" && setMenuFor(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuFor]);

  const legSelect = (p) => (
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
  );

  // The stop's main action, as in the design: reserve, or directions.
  const action = (p) =>
    p.category === "Food" && p.reservable && !p.booked && (reserveHref || p.website) ? (
      <a
        href={reserveHref ? reserveHref(p) : p.website}
        {...(reserveHref ? {} : { target: "_blank", rel: "noopener noreferrer" })}
        className="inline-flex min-h-11 items-center whitespace-nowrap rounded-full bg-lagoon px-4 font-bold text-white no-underline hover:opacity-90"
      >
        Reserve a table
      </a>
    ) : p.mapsUrl ? (
      <a
        href={p.mapsUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex min-h-11 items-center font-semibold text-link hover:text-ink"
      >
        Directions
      </a>
    ) : null;

  const menuItem =
    "block w-full rounded-sm px-3 py-2.5 text-left hover:bg-paper disabled:opacity-40 disabled:hover:bg-transparent";

  return (
    <ol className="border-t border-line">
      {blocks.map((block) => {
        const items = ordered.filter((p) => p.timeBlock === block);
        const blockKey = `block:${block}`;
        // A time of day with nothing in it only shows while dragging, so a
        // stop can be dropped there.
        if (items.length === 0 && !draggingId) return null;
        return (
          <li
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
            className={`transition-colors ${dropTarget === blockKey ? "bg-lagoon-tint" : ""}`}
          >
            <div className="flex items-center justify-between gap-3 border-b border-line py-2.5 text-sm text-ink-muted">
              <h3 className="font-bold text-ink">
                {block} <span className="font-normal text-ink-muted">{TIME_RANGE_LABELS[block]}</span>
              </h3>
              {blockWeather?.[block] && (
                <span className="flex items-center gap-1.5 whitespace-nowrap" title={blockWeather[block].condition}>
                  <WeatherIcon condition={blockWeather[block].condition} size={18} />
                  {formatTemp(blockWeather[block].temp, unit)}
                  {blockWeather[block].rainChance >= 20 && `, ${blockWeather[block].rainChance}% rain`}
                </span>
              )}
            </div>
            <ol>
              {items.length === 0 && (
                <li className="my-2 flex min-h-16 items-center justify-center rounded-md border-2 border-dashed border-field-border text-sm text-ink-muted">
                  Drop here for the {block.toLowerCase()}
                </li>
              )}
              {items.map((p) => {
                const t = times[p.id];
                const leg = legsByFromId[p.id];
                const selected = selectedId === p.id;
                return (
                  <li key={p.id}>
                    <div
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
                      className={`relative grid grid-cols-[32px_minmax(0,1fr)_44px] items-start gap-3 border-b border-line py-[18px] transition-colors sm:grid-cols-[28px_72px_32px_minmax(0,1fr)_auto_44px] sm:gap-3.5 ${
                        draggingId === p.id
                          ? "opacity-40"
                          : dropTarget === p.id
                            ? "shadow-[0_-3px_0_0_var(--marigold)]"
                            : selected
                              ? "bg-lagoon-tint"
                              : ""
                      }`}
                    >
                      <span
                        className="hidden h-11 w-7 cursor-grab items-center justify-center text-ink-muted hover:text-ink active:cursor-grabbing sm:flex"
                        title="Drag to reorder"
                        aria-hidden="true"
                      >
                        <svg width="14" height="20" viewBox="0 0 14 20" fill="currentColor"><circle cx="4" cy="4" r="1.8" /><circle cx="10" cy="4" r="1.8" /><circle cx="4" cy="10" r="1.8" /><circle cx="10" cy="10" r="1.8" /><circle cx="4" cy="16" r="1.8" /><circle cx="10" cy="16" r="1.8" /></svg>
                      </span>

                      <span className={`hidden pt-1.5 font-bold sm:block ${t?.overruns ? "text-marigold-ink" : ""}`}>
                        {t ? formatClock(t.arrive) : ""}
                      </span>

                      <span
                        className={`mt-1 flex h-8 w-8 items-center justify-center rounded-full font-bold ${
                          selected ? "bg-marigold text-[#132238]" : "bg-ink-surface text-[#F1F4F2]"
                        }`}
                      >
                        {numberOf(p.id)}
                      </span>

                      <div className="min-w-0">
                        {t && (
                          <p className={`font-bold sm:hidden ${t.overruns ? "text-marigold-ink" : ""}`}>
                            {formatClock(t.arrive)}
                          </p>
                        )}
                        <h3 className="text-lg font-bold">
                          <button
                            type="button"
                            onClick={() => onSelect(selected ? null : p.id)}
                            className="text-left hover:underline"
                            title="Show on the map"
                          >
                            {p.name}
                          </button>
                        </h3>
                        <p className="mt-1 text-ink-muted">
                          {t ? `Until ${formatClock(t.leave)}. ` : ""}
                          {Number.isFinite(p.fixedTime) ? "Set time. " : ""}
                          {p.address}
                        </p>
                        {p.note && openDetails !== p.id && (
                          <p className="mt-1 line-clamp-2 italic text-ink-muted">{p.note}</p>
                        )}

                        <div className="mt-2 flex flex-wrap items-center gap-2.5 text-sm text-ink-muted">
                          {p.booked ? (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-booked-tint px-2.5 py-1 font-bold text-lagoon-deep">
                              <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l5 5L20 7" /></svg>
                              Booked
                            </span>
                          ) : (
                            (p.reservable || p.booked === false) && (
                              <span className="rounded-full bg-marigold-tint px-2.5 py-1 font-bold text-marigold-ink">
                                To book
                              </span>
                            )
                          )}
                          {(p.reservable || p.booked !== undefined) && (
                            <button
                              type="button"
                              onClick={() => onUpdate(p.id, { booked: !p.booked })}
                              className="font-semibold text-link underline hover:text-ink"
                            >
                              {p.booked ? "Mark as not booked" : "Mark as booked"}
                            </button>
                          )}
                          <label className="flex items-center gap-1.5">
                            <span className="sr-only">Time to spend at {p.name}</span>
                            <select
                              value={visitMinutes(p)}
                              onChange={(e) => onDurationChange(p.id, Number(e.target.value))}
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
                          </label>
                          {p.website && !(p.category === "Food" && p.reservable && !p.booked) && (
                            <a href={p.website} target="_blank" rel="noopener noreferrer" className="font-semibold text-link underline hover:text-ink">
                              Website
                            </a>
                          )}
                          {p.category === "Food" && p.phoneIntl && (
                            <a href={`tel:${p.phoneIntl.replace(/\s+/g, "")}`} className="font-semibold text-link underline hover:text-ink">
                              Call
                            </a>
                          )}
                        </div>

                        {!issues[p.id] && t?.waitedFor > 0 && (
                          <p className="mt-1.5 text-sm text-ink-muted">
                            Opens at {formatClock(t.arrive)}, so the plan has you arrive then.
                          </p>
                        )}
                        {issues[p.id] && (
                          <p className="mt-1.5 text-sm font-semibold text-marigold-ink">{issues[p.id]}</p>
                        )}

                        <div className="mt-2 sm:hidden">{action(p)}</div>

                        {openDetails === p.id && (
                          <StopDetails
                            place={p}
                            onUpdate={(patch) => onUpdate(p.id, patch)}
                            onClose={() => setOpenDetails(null)}
                            tripDays={tripDays.filter((d) => d.n !== dayNumber)}
                            onMoveToDay={(n, copy) => {
                              setOpenDetails(null);
                              onMoveToDay(p, n, copy);
                            }}
                          />
                        )}
                      </div>

                      <div className="hidden sm:block">{action(p)}</div>

                      <button
                        type="button"
                        onClick={() => setMenuFor(menuFor === p.id ? null : p.id)}
                        aria-haspopup="menu"
                        aria-expanded={menuFor === p.id}
                        aria-label={`More options for ${p.name}`}
                        className={`flex h-11 w-11 items-center justify-center rounded-full border ${
                          menuFor === p.id ? "border-ink-surface bg-lagoon-tint" : "border-line"
                        } text-ink`}
                      >
                        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" /></svg>
                      </button>

                      {menuFor === p.id && (
                        <>
                          <button
                            type="button"
                            aria-label="Close menu"
                            tabIndex={-1}
                            onClick={() => setMenuFor(null)}
                            className="fixed inset-0 z-10 cursor-default"
                          />
                          <ul
                            role="menu"
                            aria-label={`Options for ${p.name}`}
                            className="absolute right-0 top-[66px] z-20 min-w-[220px] rounded-md border border-line bg-surface p-1.5 shadow-pop"
                          >
                            {[
                              ["Change time", () => setOpenDetails(p.id)],
                              ["Move to another day", () => setOpenDetails(p.id), tripDays.length < 2],
                              [p.note ? "Edit the note" : "Add a note", () => setOpenDetails(p.id)],
                              ["Move earlier", () => onChange(movePlace(ordered, p.id, -1)), !canMove(ordered, p.id, -1)],
                              ["Move later", () => onChange(movePlace(ordered, p.id, 1)), !canMove(ordered, p.id, 1)],
                            ].map(([label, run, disabled]) => (
                              <li key={label} role="none">
                                <button
                                  type="button"
                                  role="menuitem"
                                  disabled={disabled}
                                  onClick={() => {
                                    setMenuFor(null);
                                    run();
                                  }}
                                  className={menuItem}
                                >
                                  {label}
                                </button>
                              </li>
                            ))}
                            <li role="none">
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setMenuFor(null);
                                  onRemove(p);
                                }}
                                className={`${menuItem} text-danger`}
                              >
                                Remove from day
                              </button>
                            </li>
                          </ul>
                        </>
                      )}
                    </div>

                    {leg && (
                      <div
                        className={`flex flex-wrap items-center gap-2 border-b border-line py-1.5 pl-[44px] text-sm sm:pl-[128px] ${
                          leg.far ? "text-marigold-ink" : "text-ink-muted"
                        }`}
                      >
                        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M12 4v16M6 14l6 6 6-6" /></svg>
                        <span className="min-w-0">
                          {leg.label}
                          {leg.far ? " (far)" : ""}
                        </span>
                        {legSelect(p)}
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
          </li>
        );
      })}
    </ol>
  );
}

// Per-stop options: fixed time, note, move or copy to another day.
function StopDetails({ place, onUpdate, onClose, tripDays, onMoveToDay }) {
  const [note, setNote] = useState(place.note ?? "");
  const [target, setTarget] = useState("");
  // 5:00 AM to 1:45 AM, every 15 minutes
  const timeOptions = Array.from({ length: (26 * 60 - 5 * 60) / 15 }, (_, i) => 5 * 60 + i * 15);

  return (
    <div className="mt-3 space-y-3 rounded-md border border-line bg-paper p-3 text-sm">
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

      <button type="button" onClick={onClose} className="font-semibold text-link underline">
        Done
      </button>
    </div>
  );
}

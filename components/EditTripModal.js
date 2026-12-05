"use client";

import { useState, useRef, useCallback, useEffect } from "react";
import { DayPicker } from "react-day-picker";
import "react-day-picker/dist/style.css";
import { updateTrip } from "@/lib/storage";

import { nextRange } from "@/lib/utils";

function fmt(date) {
  if (!date) return "";
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export default function EditTripModal({ trip, onClose, onSave }) {
  const [query, setQuery] = useState(trip.destination ?? "");
  const [destination, setDestination] = useState({
    name: trip.destination,
    placeId: trip.placeId,
  });
  const [suggestions, setSuggestions] = useState([]);
  const [searching, setSearching] = useState(false);

  const toDate = (iso) => (iso ? new Date(iso) : undefined);
  const [range, setRange] = useState({
    from: toDate(trip.startDate),
    to: toDate(trip.endDate),
  });

  const handleRangeSelect = (_selected, day) => {
    setRange((r) => nextRange(r, day));
  };

  const debounce = useRef(null);

  const fetchSuggestions = useCallback((text) => {
    if (!text.trim()) {
      setSuggestions([]);
      return;
    }
    clearTimeout(debounce.current);
    debounce.current = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(
          `/api/places?input=${encodeURIComponent(text)}`,
        );
        const data = await res.json();
        setSuggestions(data.predictions ?? []);
      } catch {
        setSuggestions([]);
      } finally {
        setSearching(false);
      }
    }, 300);
  }, []);

  const handleQueryChange = (e) => {
    setQuery(e.target.value);
    setDestination(null);
    fetchSuggestions(e.target.value);
  };

  const selectSuggestion = (s) => {
    setDestination({ name: s.description, placeId: s.place_id });
    setQuery(s.description);
    setSuggestions([]);
  };

  const canSave = destination?.name && range.from && range.to;

  const handleSave = () => {
    if (!canSave) return;
    const updated = updateTrip(trip.id, {
      destination: destination.name,
      placeId: destination.placeId,
      startDate: range.from.toISOString(),
      endDate: range.to.toISOString(),
    });
    onSave(updated);
  };

  // Close on backdrop click
  const handleBackdrop = (e) => {
    if (e.target === e.currentTarget) onClose();
  };

  // Close on Escape
  useEffect(() => {
    const handler = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-[#132238]/60 px-4 font-sans"
      onClick={handleBackdrop}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-trip-h"
        className="w-full max-w-md max-h-[92vh] overflow-y-auto rounded-md border border-line bg-surface p-4 text-ink shadow-pop space-y-5 sm:p-6"
      >
        {/* Header */}
        <div className="flex items-center justify-between">
          <h2 id="edit-trip-h" className="font-display text-[clamp(32px,4.5vw,40px)] font-extrabold leading-none">
            Edit trip
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-11 w-11 items-center justify-center rounded-full text-ink-muted hover:bg-paper hover:text-ink"
          >
            <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>

        {/* Destination */}
        <div className="space-y-1.5">
          <label htmlFor="edit-dest" className="text-sm font-semibold">
            Destination
          </label>
          <div className="relative">
            <input
              id="edit-dest"
              type="text"
              value={query}
              onChange={handleQueryChange}
              placeholder="City or country"
              className="w-full rounded-sm border border-field-border bg-surface px-3 py-2.5 text-base text-ink placeholder-ink-muted"
            />
            {searching && (
              <div className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin rounded-full border-2 border-line border-t-ink-muted" />
            )}
            {suggestions.length > 0 && (
              <ul className="absolute left-0 right-0 top-full z-50 mt-1 overflow-hidden rounded-md border border-line bg-surface shadow-pop">
                {suggestions.map((s) => (
                  <li
                    key={s.place_id}
                    onMouseDown={() => selectSuggestion(s)}
                    className="cursor-pointer border-b border-line px-3 py-2.5 text-sm last:border-0 hover:bg-paper"
                  >
                    {s.description}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* Dates */}
        <div className="space-y-1.5">
          <span className="text-sm font-semibold">Dates</span>
          {range.from && range.to ? (
            <div className="flex items-center justify-between rounded-md bg-lagoon-tint px-3 py-2.5 text-lagoon-deep">
              <span>
                {fmt(range.from)} to {fmt(range.to)}
              </span>
              <button
                type="button"
                onClick={() => setRange({ from: undefined, to: undefined })}
                className="text-sm font-semibold underline"
              >
                Clear dates
              </button>
            </div>
          ) : (
            <p className="text-sm text-ink-muted">
              {range.from ? "Now pick the last day." : "Pick the first day, then the last."}
            </p>
          )}
          <DayPicker
            mode="range"
            selected={range}
            onSelect={handleRangeSelect}
            disabled={{ before: new Date() }}
            className="et-calendar et-calendar--ds font-sans"
          />
        </div>

        {/* Actions */}
        <div className="flex gap-2.5 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-full border border-field-border py-3 font-semibold text-link hover:border-ink"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={!canSave}
            className="flex-1 rounded-full bg-lagoon py-3 font-bold text-white disabled:opacity-40"
          >
            Save changes
          </button>
        </div>
      </div>
    </div>
  );
}

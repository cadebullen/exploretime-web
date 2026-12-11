"use client";

import { readApi } from "@/lib/apiCache";
import { useEffect, useRef, useState } from "react";

// Search box for any kind of place near the trip's city. Calls
// onPick({ id, name, address }) when a result is chosen. `children` is shown
// under the results (options, a Cancel button…).
export default function PlaceSearch({
  tripPlaceId,
  placeholder,
  onPick,
  onCancel,
  busy = false,
  error: outsideError = null,
  children,
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState(null);
  const timer = useRef(null);

  useEffect(() => {
    clearTimeout(timer.current);
    if (query.trim().length < 2) {
      setResults([]);
      return;
    }
    timer.current = setTimeout(async () => {
      setSearching(true);
      setError(null);
      try {
        const params = new URLSearchParams({ input: query });
        if (tripPlaceId) params.set("placeId", tripPlaceId);
        const res = await fetch(`/api/place-search?${params}`);
        const data = await readApi(res);
        if (data.error) setError(data.error);
        setResults(data.predictions ?? []);
      } catch {
        setError("Couldn't reach the server.");
      } finally {
        setSearching(false);
      }
    }, 300);
    return () => clearTimeout(timer.current);
  }, [query, tripPlaceId]);

  return (
    <div className="space-y-3 rounded-md border border-line bg-surface p-4">
      <div className="relative">
        <input
          type="text"
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === "Escape" && onCancel?.()}
          placeholder={placeholder}
          className="w-full rounded-sm border border-field-border bg-surface px-3 py-2.5 text-base text-ink placeholder-ink-muted"
        />
        {(searching || busy) && (
          <div className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin rounded-full border-2 border-line border-t-ink-muted" />
        )}
      </div>

      {results.length > 0 && (
        <ul className="max-h-64 divide-y divide-line overflow-y-auto rounded-md border border-line">
          {results.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                onClick={() => onPick(r)}
                disabled={busy}
                className="w-full px-3 py-2.5 text-left hover:bg-paper"
              >
                <span className="block font-semibold">{r.name}</span>
                <span className="block truncate text-sm text-ink-muted">
                  {r.address}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {(outsideError || error) && (
        <p role="alert" className="text-sm text-marigold-ink">{outsideError || error}</p>
      )}

      {children}
    </div>
  );
}

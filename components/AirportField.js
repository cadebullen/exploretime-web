"use client";

import { useEffect, useRef, useState } from "react";
import { readApi } from "@/lib/apiCache";
import { input, label as labelClass } from "@/lib/ui";

export const placeLabel = (p) => (p ? `${p.type === "city" ? p.name : `${p.city || p.name}, ${p.name}`} (${p.code})` : "");

// From / To field with airport and city suggestions (/api/flights/places).
// value: { code, name, city, type } | null. City codes (NYC) cover every
// airport in the city, so they're listed first.
// bare: no box around the input, for a field that sits in a larger card
// (the boarding pass on the add-a-trip page).
export default function AirportField({ id, label, value, onChange, placeholder, bare = false }) {
  const [text, setText] = useState(placeLabel(value));
  const [options, setOptions] = useState([]);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState(null);
  const timer = useRef(null);

  // A new value from outside replaces what's typed.
  const [shownValue, setShownValue] = useState(value);
  if (value !== shownValue) {
    setShownValue(value);
    setText(placeLabel(value));
  }

  const search = (term) => {
    clearTimeout(timer.current);
    if (term.trim().length < 2) {
      setOptions([]);
      return;
    }
    timer.current = setTimeout(async () => {
      try {
        const data = await readApi(await fetch(`/api/flights/places?term=${encodeURIComponent(term.trim())}`));
        setError(data.rateLimited ? data.error : null);
        setOptions(data.places ?? []);
        setOpen(true);
      } catch {
        setOptions([]);
      }
    }, 250);
  };

  return (
    <div className={bare ? "flex flex-col gap-1" : "relative flex flex-[1_1_200px] flex-col gap-1.5"}>
      <label htmlFor={id} className={bare ? "text-sm font-semibold text-ink-muted" : labelClass}>{label}</label>
      <input
        id={id}
        value={text}
        autoComplete="off"
        placeholder={placeholder}
        role="combobox"
        aria-expanded={open && options.length > 0}
        aria-controls={`${id}-list`}
        onChange={(e) => {
          setText(e.target.value);
          onChange(null);
          search(e.target.value);
        }}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onFocus={() => options.length && setOpen(true)}
        className={bare ? "w-full truncate bg-transparent text-xl font-bold text-ink outline-none placeholder:font-semibold placeholder:text-ink-muted" : input}
      />
      {open && options.length > 0 && (
        <ul id={`${id}-list`} role="listbox" className="absolute left-0 right-0 top-full z-30 mt-1 max-h-72 overflow-y-auto rounded-md border border-line bg-surface shadow-pop">
          {options.map((p) => (
            <li key={`${p.type}:${p.code}`} role="option" aria-selected={value?.code === p.code}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onChange(p);
                  setOpen(false);
                }}
                className="flex w-full items-baseline justify-between gap-3 border-b border-line px-3.5 py-2.5 text-left last:border-0 hover:bg-paper"
              >
                <span>
                  <strong className="block">{p.type === "city" ? `${p.name}, all airports` : p.name}</strong>
                  <span className="text-sm text-ink-muted">{[p.type === "airport" ? p.city : null, p.country].filter(Boolean).join(", ")}</span>
                </span>
                <span className="font-bold text-ink-muted">{p.code}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && <span role="alert" className="text-sm font-semibold text-marigold-ink">{error}</span>}
    </div>
  );
}

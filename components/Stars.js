"use client";

// Five stars. With onChange it's an input (tap a star, tap again to clear);
// without, it shows a rating.
export default function Stars({ value = 0, onChange = null, label, size = 24 }) {
  const star = (n) => (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill={n <= Math.round(value) ? "var(--marigold)" : "none"} stroke={n <= Math.round(value) ? "var(--marigold)" : "var(--field-border)"} strokeWidth="1.8" strokeLinejoin="round">
      <path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z" />
    </svg>
  );
  if (!onChange) {
    return (
      <span className="inline-flex" role="img" aria-label={`${value || 0} out of 5 stars`}>
        {[1, 2, 3, 4, 5].map((n) => <span key={n}>{star(n)}</span>)}
      </span>
    );
  }
  return (
    <span className="flex" role="group" aria-label={label}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" aria-label={`${n} star${n === 1 ? "" : "s"}`} aria-pressed={value === n} onClick={() => onChange(value === n ? 0 : n)} className="flex h-11 w-11 items-center justify-center">
          {star(n)}
        </button>
      ))}
    </span>
  );
}

// Marks a part of a page that holds the design's layout until real data or a
// backend is connected. Search the code for "PLACEHOLDER" to find them all.
export function PlaceholderTag({ children = "Placeholder, coming later", className = "" }) {
  return (
    <span className={`inline-flex rounded-full bg-marigold-tint px-2.5 py-1 text-sm font-bold text-marigold-ink ${className}`}>
      {children}
    </span>
  );
}

// A full-width note at the top of a page that is mostly placeholder.
export function PlaceholderBanner({ children }) {
  return (
    <div role="note" className="mb-8 flex flex-wrap items-center gap-3 rounded-md bg-marigold-tint px-4 py-3.5">
      <PlaceholderTag className="bg-surface">Placeholder</PlaceholderTag>
      <p className="text-ink">{children}</p>
    </div>
  );
}

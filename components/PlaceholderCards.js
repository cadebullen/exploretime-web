// Placeholder cards from the design's trip plan screen. They hold the layout
// until real data is wired in, so every value is a [BRACKETED] placeholder and
// nothing is clickable. Search for "PLACEHOLDER" to find them later.

function PlaceholderNote() {
  return (
    <p className="mb-3 inline-flex rounded-full bg-marigold-tint px-2.5 py-1 text-sm font-bold text-marigold-ink">
      Placeholder, coming later
    </p>
  );
}

// PLACEHOLDER: needs transit, rideshare and taxi estimates between the day's stops.
export function GettingAroundCard() {
  const rows = [
    ["Public transit", "[TIME]"],
    ["Uber or Bolt", "[TIME], about [PRICE]"],
    ["Taxi", "[TIME], about [PRICE]"],
    ["Bike", "[TIME]"],
    ["Rental car", "[PARKING NOTE]"],
  ];
  return (
    <div className="rounded-md border border-dashed border-field-border bg-surface p-[22px]">
      <PlaceholderNote />
      <h2 className="mb-1.5 text-lg font-bold">Getting around today</h2>
      <p className="mb-3 text-sm text-ink-muted">[FIRST STOP] to [LAST STOP], about [DISTANCE]</p>
      <ul>
        {rows.map(([mode, value], i) => (
          <li
            key={mode}
            className={`flex justify-between gap-3 py-2.5 ${i < rows.length - 1 ? "border-b border-line" : ""}`}
          >
            <span>{mode}</span>
            <strong className="text-right">{value}</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}

// PLACEHOLDER: needs a Beauty and self-care interest and a Places search near
// the starting point.
export function BeautyNearbyCard() {
  const rows = [
    ["[SPA NAME]", "[SERVICES]. [DISTANCE]"],
    ["[BARBERSHOP NAME]", "[SERVICES]. [DISTANCE]"],
    ["[SALON NAME]", "[SERVICES]. [DISTANCE]"],
  ];
  return (
    <div className="rounded-md border border-dashed border-field-border bg-surface p-[22px]">
      <PlaceholderNote />
      <h2 className="mb-1.5 text-lg font-bold">Beauty and self-care nearby</h2>
      <p className="mb-3 text-sm text-ink-muted">
        Near your starting point. Will show when Beauty and self-care is one of
        your interests.
      </p>
      <ul className="flex flex-col gap-3">
        {rows.map(([name, detail]) => (
          <li key={name} className="flex items-center justify-between gap-2.5">
            <div>
              <strong>{name}</strong>
              <p className="mt-0.5 text-sm text-ink-muted">{detail}</p>
            </div>
            <span className="font-bold text-ink-muted" aria-disabled="true">
              Book
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

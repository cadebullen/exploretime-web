// Display helpers for the Flights page: times, durations, filtering and
// sorting fares from /api/flights/prices.

// "2027-01-10T18:30:00-05:00" → "18:30" (local time at the airport).
export function clockOf(iso) {
  const m = /T(\d{2}):(\d{2})/.exec(iso ?? "");
  if (!m) return "";
  const h = Number(m[1]);
  const suffix = h < 12 ? "AM" : "PM";
  const h12 = h % 12 || 12;
  return m[2] === "00" ? `${h12} ${suffix}` : `${h12}:${m[2]} ${suffix}`;
}

export function hourOf(iso) {
  const m = /T(\d{2}):/.exec(iso ?? "");
  return m ? Number(m[1]) : null;
}

// "Sat, Jan 10" from the date part, without time zone shifts.
export function dayOf(iso) {
  const d = /^(\d{4}-\d{2}-\d{2})/.exec(iso ?? "")?.[1];
  return d ? new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }) : "";
}

export function durationLabel(min) {
  if (!Number.isFinite(min) || min <= 0) return "";
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? (m ? `${h} h ${m} m` : `${h} h`) : `${m} m`;
}

export function stopsLabel(n) {
  if (n == null) return "";
  return n === 0 ? "Nonstop" : `${n} stop${n === 1 ? "" : "s"}`;
}

// Which part of the day a flight leaves, by local hour.
export function leavesPart(iso) {
  const h = hourOf(iso);
  if (h == null) return null;
  if (h < 5) return "overnight";
  if (h < 12) return "morning";
  if (h < 17) return "afternoon";
  if (h < 22) return "evening";
  return "overnight";
}

export const LEAVES = [
  ["any", "Any time"],
  ["morning", "Morning"],
  ["afternoon", "Afternoon"],
  ["evening", "Evening"],
  ["overnight", "Overnight"],
];

export const SORTS = [
  ["price", "Lowest price"],
  ["duration", "Shortest"],
  ["depart", "Earliest departure"],
];

// filters: { stops: "any" | "0" | "1", leaves, airline: "all" | code, sort }
export function filterFares(fares, { stops = "any", leaves = "any", airline = "all", sort = "price" } = {}) {
  const list = fares.filter(
    (f) =>
      (stops === "any" || (f.transfers ?? 99) <= Number(stops)) &&
      (leaves === "any" || leavesPart(f.departAt) === leaves) &&
      (airline === "all" || f.airline === airline),
  );
  const key = {
    price: (f) => f.price ?? Infinity,
    duration: (f) => f.durationMin ?? Infinity,
    depart: (f) => f.departAt ?? "",
  }[sort] ?? ((f) => f.price);
  return [...list].sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));
}

// Labels for the best fares: { [index in fares]: "Cheapest" | "Fastest" }.
export function fareTags(fares) {
  if (!fares.length) return {};
  const cheapest = fares.reduce((b, f, i) => (f.price < fares[b].price ? i : b), 0);
  const withTime = fares.map((f, i) => [f.durationMin, i]).filter(([d]) => Number.isFinite(d));
  const fastest = withTime.length ? withTime.reduce((b, x) => (x[0] < b[0] ? x : b))[1] : null;
  const tags = { [cheapest]: "Cheapest" };
  if (fastest != null && fastest !== cheapest) tags[fastest] = "Fastest";
  return tags;
}

// The next `count` months as "YYYY-MM", starting with the current one.
export function nextMonths(count = 12, from = new Date()) {
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(from.getFullYear(), from.getMonth() + i, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  });
}

export function monthName(ym, style = "short") {
  return new Date(`${ym}-15T12:00:00`).toLocaleDateString("en-US", { month: style });
}

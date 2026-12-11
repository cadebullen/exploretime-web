// Server-side helpers for /api/flights/*: airport search and fare data from
// Aviasales (Travelpayouts). Airport search needs no key. Fares need
// TRAVELPAYOUTS_TOKEN (free: sign up at travelpayouts.com, join the
// Aviasales program, copy the API token from your profile).
//
// Fares are cached prices from searches people made on Aviasales in the
// last few days, for one adult. Show them as "from $X" and send people to a
// booking site for the live price.

import { memo } from "@/lib/serverCache";
import { withMarker } from "@/lib/flightLinks";

const HOUR = 3600_000;
const API = "https://api.travelpayouts.com/aviasales/v3";

export const faresConfigured = () => Boolean(process.env.TRAVELPAYOUTS_TOKEN);

async function getJSON(url, init) {
  const res = await fetch(url, init);
  let body = null;
  try {
    body = await res.json();
  } catch {
    // not JSON
  }
  if (!res.ok) {
    const err = new Error(body?.error || body?.message || `HTTP ${res.status}`);
    err.httpStatus = res.status;
    throw err;
  }
  return body;
}

// Cities and airports matching what someone typed: [{ type, code, name,
// city, country }]. City codes (e.g. NYC, LON) cover all of a city's airports.
export function searchFlightPlaces(term) {
  const key = term.toLowerCase();
  return memo(`flight-places:${key}`, 24 * HOUR, async () => {
    const params = new URLSearchParams({ term, locale: "en" });
    params.append("types[]", "city");
    params.append("types[]", "airport");
    const rows = await getJSON(`https://autocomplete.travelpayouts.com/places2?${params}`);
    return (Array.isArray(rows) ? rows : [])
      .filter((r) => /^[A-Z]{3}$/.test(r?.code ?? ""))
      .slice(0, 10)
      .map((r) => ({
        type: r.type === "airport" ? "airport" : "city",
        code: r.code,
        name: r.name,
        city: r.type === "airport" ? (r.city_name ?? null) : r.name,
        country: r.country_name ?? r.country_code ?? null,
      }));
  });
}

function fareFrom(row, currency) {
  return {
    price: row.price,
    currency,
    airline: row.airline ?? null,
    flightNumber: row.flight_number ? String(row.flight_number) : null,
    origin: row.origin_airport ?? row.origin ?? null,
    destination: row.destination_airport ?? row.destination ?? null,
    departAt: row.departure_at ?? null,
    returnAt: row.return_at ?? null,
    transfers: row.transfers ?? null,
    returnTransfers: row.return_transfers ?? null,
    durationMin: row.duration ?? null,
    url: row.link ? withMarker(row.link) : null,
  };
}

async function pricesForDates({ origin, destination, departAt, returnAt, currency }) {
  const params = new URLSearchParams({
    origin,
    destination,
    departure_at: departAt,
    currency: currency.toLowerCase(),
    market: "us",
    sorting: "price",
    limit: "10",
    one_way: returnAt ? "false" : "true",
  });
  if (returnAt) params.set("return_at", returnAt);
  const body = await getJSON(`${API}/prices_for_dates?${params}`, {
    headers: { "X-Access-Token": process.env.TRAVELPAYOUTS_TOKEN },
  });
  if (body?.success === false) throw new Error(body.error || "Fare service error");
  return Array.isArray(body?.data) ? body.data : [];
}

// Cheapest known fares for these dates. If nobody searched those exact days
// recently, falls back to the cheapest in the same month(s) and says so
// (exact: false).
export function cheapestFares({ origin, destination, depart, ret, currency }) {
  const key = `fares:${origin}:${destination}:${depart}:${ret ?? ""}:${currency}`;
  return memo(key, HOUR, async () => {
    let rows = await pricesForDates({ origin, destination, departAt: depart, returnAt: ret, currency });
    let exact = true;
    if (!rows.length) {
      rows = await pricesForDates({
        origin,
        destination,
        departAt: depart.slice(0, 7),
        returnAt: ret?.slice(0, 7),
        currency,
      });
      exact = false;
    }
    return { exact, fares: rows.map((r) => fareFrom(r, currency.toUpperCase())) };
  });
}

// Cheapest known fare in each month, for a "price by month" chart:
// [{ month: "2027-01", price, departAt, url }].
export function faresByMonth({ origin, destination, currency }) {
  const key = `fare-months:${origin}:${destination}:${currency}`;
  return memo(key, 6 * HOUR, async () => {
    const params = new URLSearchParams({
      origin,
      destination,
      currency: currency.toLowerCase(),
      market: "us",
      group_by: "month",
    });
    const body = await getJSON(`${API}/grouped_prices?${params}`, {
      headers: { "X-Access-Token": process.env.TRAVELPAYOUTS_TOKEN },
    });
    if (body?.success === false) throw new Error(body.error || "Fare service error");
    return Object.entries(body?.data ?? {})
      .filter(([month, row]) => /^\d{4}-\d{2}$/.test(month) && Number.isFinite(row?.price))
      .map(([month, row]) => ({
        month,
        price: row.price,
        departAt: row.departure_at ?? null,
        url: row.link ? withMarker(row.link) : null,
      }))
      .sort((a, b) => a.month.localeCompare(b.month));
  });
}

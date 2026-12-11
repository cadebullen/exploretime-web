// Links that open a flight search on a booking site with the trip filled in.
// ExploreTime doesn't sell flights: people compare and book on these sites.
// Works in the browser and on the server; needs no API keys.
//
// These follow each site's public search URLs, which they can change at any
// time. Keep them all here so a broken one is a one-line fix.
//
// Aviasales links carry our Travelpayouts partner id (marker) when it's set,
// so bookings made through them earn a commission.

export const MARKER = process.env.NEXT_PUBLIC_TRAVELPAYOUTS_MARKER || "";

const IATA = /^[A-Z]{3}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

const ddmm = (d) => d.slice(8, 10) + d.slice(5, 7); // 2027-01-10 → 1001
const yymmdd = (d) => d.slice(2, 4) + d.slice(5, 7) + d.slice(8, 10); // → 270110

// Adds our partner id to an Aviasales URL or path ("/search/…" from the
// Data API's `link` field).
export function withMarker(urlOrPath) {
  const url = new URL(urlOrPath, "https://www.aviasales.com");
  if (MARKER) url.searchParams.set("marker", MARKER);
  return url.toString();
}

// { from, to }: IATA city or airport codes ("NYC", "LIS"). depart / ret:
// YYYY-MM-DD (ret optional for one-way). adults: 1–9.
// Returns [{ id, name, url }] in display order, or [] if the input is
// incomplete.
export function flightSearchLinks({ from, to, depart, ret, adults = 1 }) {
  from = String(from ?? "").toUpperCase();
  to = String(to ?? "").toUpperCase();
  if (!IATA.test(from) || !IATA.test(to) || !DAY.test(depart ?? "")) return [];
  const back = DAY.test(ret ?? "") && ret >= depart ? ret : null;
  const n = Math.min(Math.max(parseInt(adults, 10) || 1, 1), 9);

  const googleQuery =
    `Flights from ${from} to ${to} on ${depart}` +
    (back ? ` through ${back}` : " one way") +
    (n > 1 ? ` for ${n} adults` : "");

  return [
    {
      id: "google",
      name: "Google Flights",
      url: `https://www.google.com/travel/flights?q=${encodeURIComponent(googleQuery)}`,
    },
    {
      id: "skyscanner",
      name: "Skyscanner",
      url:
        `https://www.skyscanner.com/transport/flights/${from.toLowerCase()}/${to.toLowerCase()}/` +
        `${yymmdd(depart)}/${back ? `${yymmdd(back)}/` : ""}?adultsv2=${n}`,
    },
    {
      id: "kayak",
      name: "KAYAK",
      url: `https://www.kayak.com/flights/${from}-${to}/${depart}${back ? `/${back}` : ""}${n > 1 ? `/${n}adults` : ""}`,
    },
    {
      id: "aviasales",
      name: "Aviasales",
      url: withMarker(`/search/${from}${ddmm(depart)}${to}${back ? ddmm(back) : ""}${n}`),
    },
  ];
}

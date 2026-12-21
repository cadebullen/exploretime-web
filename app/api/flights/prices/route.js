import { apiError, isIsoDate, intParam, rateLimit } from "@/lib/api";
import { flightSearchLinks } from "@/lib/flightLinks";
import { cheapestFares, faresConfigured } from "@/lib/flightsServer";

const IATA = /^[A-Z]{3}$/;
const CURRENCY = /^[A-Z]{3}$/;

// GET /api/flights/prices?origin=NYC&destination=LIS&depart=2027-01-10
//                         &return=2027-01-17&adults=2&currency=USD
// → {
//     links: [{ id, name, url }],   // booking sites, always present
//     configured: boolean,          // false until TRAVELPAYOUTS_TOKEN is set
//     exact: boolean,               // false = cheapest in those months instead
//     fares: [{ price, currency, airline, flightNumber, origin, destination,
//               departAt, returnAt, transfers, returnTransfers, durationMin,
//               url }]
//   }
// Fares are recent cached prices for one adult: show them as "from".
export async function GET(request) {
  const limited = await rateLimit(request, "flight-prices", { limit: 30, shared: true });
  if (limited) return limited;

  const p = new URL(request.url).searchParams;
  const origin = (p.get("origin") ?? "").toUpperCase();
  const destination = (p.get("destination") ?? "").toUpperCase();
  const depart = p.get("depart");
  const ret = p.get("return") || null;
  const currency = (p.get("currency") ?? "USD").toUpperCase();
  const adults = intParam(p.get("adults"), { min: 1, max: 9, fallback: 1 });

  if (!IATA.test(origin) || !IATA.test(destination)) {
    return apiError("'origin' and 'destination' must be 3-letter airport or city codes");
  }
  if (origin === destination) return apiError("'origin' and 'destination' are the same");
  if (!isIsoDate(depart)) return apiError("Missing or invalid 'depart' (YYYY-MM-DD)");
  if (ret && (!isIsoDate(ret) || ret < depart)) return apiError("Invalid 'return' (YYYY-MM-DD, not before 'depart')");
  if (!CURRENCY.test(currency)) return apiError("'currency' must be 3 letters, e.g. USD");

  const links = flightSearchLinks({ from: origin, to: destination, depart, ret, adults });
  if (!faresConfigured()) return Response.json({ links, configured: false, exact: true, fares: [] });

  try {
    const { exact, fares } = await cheapestFares({ origin, destination, depart, ret, currency });
    return Response.json({ links, configured: true, exact, fares });
  } catch (err) {
    console.error("[Flight prices]", err.message);
    // The links still work, so this isn't a failed request.
    return Response.json({ links, configured: true, exact: true, fares: [], error: "Fares unavailable right now" });
  }
}

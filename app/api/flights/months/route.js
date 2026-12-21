import { apiError, rateLimit } from "@/lib/api";
import { faresByMonth, faresConfigured } from "@/lib/flightsServer";

const IATA = /^[A-Z]{3}$/;

// GET /api/flights/months?origin=NYC&destination=LIS&currency=USD
// → { configured, months: [{ month: "2027-01", price, departAt, url }] }
// Cheapest recent fare found for each month (one adult), for a price chart.
export async function GET(request) {
  const limited = await rateLimit(request, "flight-months", { limit: 30, shared: true });
  if (limited) return limited;

  const p = new URL(request.url).searchParams;
  const origin = (p.get("origin") ?? "").toUpperCase();
  const destination = (p.get("destination") ?? "").toUpperCase();
  const currency = (p.get("currency") ?? "USD").toUpperCase();
  if (!IATA.test(origin) || !IATA.test(destination) || origin === destination) {
    return apiError("'origin' and 'destination' must be different 3-letter codes");
  }
  if (!/^[A-Z]{3}$/.test(currency)) return apiError("'currency' must be 3 letters, e.g. USD");

  if (!faresConfigured()) return Response.json({ configured: false, months: [] });
  try {
    return Response.json({ configured: true, months: await faresByMonth({ origin, destination, currency }) });
  } catch (err) {
    console.error("[Flight months]", err.message);
    return apiError("Fares unavailable right now", 502, { configured: true, months: [] });
  }
}

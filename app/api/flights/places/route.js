import { apiError, rateLimit } from "@/lib/api";
import { searchFlightPlaces } from "@/lib/flightsServer";

// GET /api/flights/places?term=lisb
// → { places: [{ type: "city" | "airport", code, name, city, country }] }
// Airport / city search for the flight form. No API key needed.
export async function GET(request) {
  const limited = await rateLimit(request, "flight-places", { limit: 120 });
  if (limited) return limited;

  const term = new URL(request.url).searchParams.get("term")?.trim() ?? "";
  if (term.length < 2) return Response.json({ places: [] });
  if (term.length > 60) return apiError("'term' is too long", 400, { places: [] });

  try {
    return Response.json({ places: await searchFlightPlaces(term) });
  } catch (err) {
    console.error("[Flight places]", err.message);
    return apiError("Airport search failed", 502, { places: [] });
  }
}

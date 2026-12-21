import { apiError, missingEnv, rateLimit } from "@/lib/api";
import { autocompletePlaces, coordsForPlace } from "@/lib/placesServer";

// GET /api/place-search?input=hotel+name&placeId=<trip destination place id>
// → { predictions: [{ id, name, address }] }
// Any kind of place (hotels, addresses, stations), near the trip's city.
export async function GET(request) {
  const limited = await rateLimit(request, "place-search", { limit: 120, shared: true });
  if (limited) return limited;

  const { searchParams } = new URL(request.url);
  const input = searchParams.get("input")?.trim() ?? "";
  if (input.length < 2) return Response.json({ predictions: [] });
  if (input.length > 150) return apiError("'input' is too long", 400, { predictions: [] });

  const noKey = missingEnv("PLACES_KEY");
  if (noKey) return noKey;

  try {
    const coords = await coordsForPlace(searchParams.get("placeId"));
    return Response.json({ predictions: await autocompletePlaces(input, coords) });
  } catch (err) {
    console.error("[Place search]", err.message);
    return apiError("Place search failed", 502, { predictions: [] });
  }
}

import { apiError, isPlaceId, missingEnv, rateLimit } from "@/lib/api";
import { placeDetails } from "@/lib/placesServer";

// GET /api/place-details?id=<place id> → { place }
// Full details for one place: hours, location, website, phone, whether it
// takes reservations.
export async function GET(request) {
  const limited = await rateLimit(request, "place-details", { limit: 120, shared: true });
  if (limited) return limited;

  const id = new URL(request.url).searchParams.get("id");
  if (!id) return apiError("Missing 'id'");
  if (!isPlaceId(id)) return apiError("Invalid 'id'");

  const noKey = missingEnv("PLACES_KEY");
  if (noKey) return noKey;

  try {
    return Response.json({ place: await placeDetails(id) });
  } catch (err) {
    console.error("[Place details]", err.message);
    return apiError("Couldn't load place details", err.httpStatus === 404 ? 404 : 502);
  }
}

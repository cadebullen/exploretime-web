import { isPlaceId, missingEnv, rateLimit } from "@/lib/api";
import { locationsForPlaces } from "@/lib/placesServer";

const MAX_IDS = 25;

// GET /api/place-locations?ids=id1,id2 → { locations: { id: { lat, lng } } }
// Used for places saved before places carried their coordinates. Ids that
// can't be found are left out.
export async function GET(request) {
  const limited = await rateLimit(request, "place-locations", { limit: 60 });
  if (limited) return limited;

  const ids = [
    ...new Set(
      (new URL(request.url).searchParams.get("ids") ?? "")
        .split(",")
        .map((s) => s.trim())
        .filter(isPlaceId),
    ),
  ].slice(0, MAX_IDS);
  if (ids.length === 0) return Response.json({ locations: {} });

  const noKey = missingEnv("PLACES_KEY");
  if (noKey) return noKey;

  return Response.json({ locations: await locationsForPlaces(ids) });
}

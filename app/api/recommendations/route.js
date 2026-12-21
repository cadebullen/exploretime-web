import { apiError, missingEnv, rateLimit } from "@/lib/api";
import { coordsForPlace, textSearch } from "@/lib/placesServer";
import {
  BASE_QUERIES,
  INTEREST_QUERIES,
  MAX_INTEREST_QUERIES,
} from "@/lib/placeCategories";

const RESULTS_PER_QUERY = 20; // the most one Places text search returns

// Adds where the place came from: its category, the time of day the search
// is meant for (used when Google has no opening hours), and the interest.
function withSource(place, q) {
  return { ...place, category: q.category, timeBlock: q.timeBlock, interest: q.id };
}

// GET /api/recommendations?city=Lisbon&placeId=...&interests=museums,cafes
// Real places near the destination for each chosen interest, plus a few
// general searches (top sights, local food, breakfast).
export async function GET(request) {
  // Each call runs several Google text searches, so keep this one tight.
  const limited = await rateLimit(request, "recommendations", { limit: 15, shared: true });
  if (limited) return limited;

  const { searchParams } = new URL(request.url);
  const city = searchParams.get("city")?.trim();
  const placeId = searchParams.get("placeId");
  const interests = (searchParams.get("interests") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter((id) => Object.hasOwn(INTEREST_QUERIES, id));

  if (!city) return apiError("Missing 'city' parameter");
  if (city.length > 100) return apiError("'city' is too long");

  const noKey = missingEnv("PLACES_KEY");
  if (noKey) return noKey;

  const coords = await coordsForPlace(placeId);
  const queries = [
    ...BASE_QUERIES,
    ...[...new Set(interests)]
      .slice(0, MAX_INTEREST_QUERIES)
      .map((id) => ({ id, ...INTEREST_QUERIES[id] })),
  ];

  const settled = await Promise.allSettled(
    queries.map((q) => textSearch(`${q.query} in ${city}`, coords)),
  );

  const byId = new Map();
  let firstError = null;
  settled.forEach((outcome, i) => {
    if (outcome.status === "rejected") {
      firstError ??= outcome.reason;
      console.error("[Recommendations]", queries[i].id, outcome.reason?.message);
      return;
    }
    outcome.value.slice(0, RESULTS_PER_QUERY).forEach((r) => {
        // A place found by an interest search beats the same place from a
        // general search, since it matches what the user asked for.
        const existing = byId.get(r.id);
        const isInterest = (id) => Object.hasOwn(INTEREST_QUERIES, id);
        if (
          !existing ||
          (isInterest(queries[i].id) && !isInterest(existing.interest))
        ) {
          byId.set(r.id, withSource(r, queries[i]));
        }
      });
  });

  if (byId.size === 0 && firstError) {
    return apiError("Couldn't load recommendations", 502);
  }

  return Response.json({ places: [...byId.values()] });
}

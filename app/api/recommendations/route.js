import { apiError, missingEnv, rateLimit } from "@/lib/api";
import { coordsForPlace, textSearch } from "@/lib/placesServer";
import {
  BASE_QUERIES,
  INTEREST_QUERIES,
  MAX_INTEREST_QUERIES,
  DIETS,
  MAX_DIETS,
} from "@/lib/placeCategories";

const RESULTS_PER_QUERY = 20; // the most one Places text search returns

// Adds where the place came from: its category, the time of day the search
// is meant for (used when Google has no opening hours), and the interest.
function withSource(place, q) {
  return {
    ...place,
    category: q.category,
    timeBlock: q.timeBlock,
    interest: q.id,
    ...(q.diets ? { diets: q.diets } : {}),
  };
}

// GET /api/recommendations?city=Lisbon&placeId=...&interests=museums,cafes
//                          &diets=vegan,halal&access=step_free
// Real places near the destination for each chosen interest, plus a few
// general searches (top sights, local food, breakfast).
//   diets   (optional, up to 3 of: vegetarian, vegan, halal, kosher,
//           gluten_free): food searches look for places that cater to
//           them, and those places carry `diets: [...]`.
//   base=0  (optional): only the interest searches, without the general
//           ones (sights, breakfast, lunch, dinner…). For cards that want
//           one kind of place, e.g. Self-care nearby: 1 search instead of 7.
//   access=step_free (optional): leaves out places Google knows have no
//           wheelchair-accessible entrance. Every place has
//           `accessibility: { entrance, restroom, seating, parking }`
//           (true / false / null = unknown).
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

  const diets = [...new Set((searchParams.get("diets") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter((id) => Object.hasOwn(DIETS, id)))].slice(0, MAX_DIETS);
  const stepFree = searchParams.get("access") === "step_free";
  const withBase = searchParams.get("base") !== "0";

  if (!city) return apiError("Missing 'city' parameter");
  if (!withBase && interests.length === 0 && diets.length === 0) return apiError("'base=0' needs 'interests' or 'diets'");
  if (city.length > 100) return apiError("'city' is too long");

  const noKey = missingEnv("PLACES_KEY");
  if (noKey) return noKey;

  const coords = await coordsForPlace(placeId);
  // With dietary needs, every food search asks for places that cater to
  // the first one, and each need gets a dedicated restaurant search.
  const dietWord = diets.length ? DIETS[diets[0]].word : null;
  const steer = (q) =>
    dietWord && q.category === "Food" ? { ...q, query: `${dietWord} ${q.query}`, diets: [diets[0]] } : q;
  const queries = [
    ...(withBase ? BASE_QUERIES.map(steer) : []),
    ...[...new Set(interests)]
      .slice(0, MAX_INTEREST_QUERIES)
      .map((id) => steer({ id, ...INTEREST_QUERIES[id] })),
    ...diets.map((d) => ({
      id: `diet_${d}`,
      query: `${DIETS[d].word} restaurants`,
      category: "Food",
      timeBlock: "Evening",
      diets: [d],
    })),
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
        if (stepFree && r.accessibility?.entrance === false) return;
        const existing = byId.get(r.id);
        const isInterest = (id) => Object.hasOwn(INTEREST_QUERIES, id);
        if (
          !existing ||
          (isInterest(queries[i].id) && !isInterest(existing.interest))
        ) {
          const place = withSource(r, queries[i]);
          // Found by several diet searches: list every need it matched.
          if (existing?.diets && place.diets) {
            place.diets = [...new Set([...existing.diets, ...place.diets])];
          }
          byId.set(r.id, place);
        } else if (existing && queries[i].diets) {
          existing.diets = [...new Set([...(existing.diets ?? []), ...queries[i].diets])];
        }
      });
  });

  if (byId.size === 0 && firstError) {
    return apiError("Couldn't load recommendations", 502);
  }

  return Response.json({ places: [...byId.values()] });
}

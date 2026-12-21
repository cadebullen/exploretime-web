import { apiError, missingEnv, rateLimit } from "@/lib/api";

// GET /api/places?input=lis → { predictions: [...] }
// City autocomplete (legacy Places Autocomplete, cities only). Used by
// onboarding and the edit-trip modal.
export async function GET(request) {
  const limited = await rateLimit(request, "places", { limit: 120 });
  if (limited) return limited;

  const input = new URL(request.url).searchParams.get("input")?.trim() ?? "";
  if (input.length < 2) return Response.json({ predictions: [] });
  if (input.length > 100) return apiError("'input' is too long");

  const noKey = missingEnv("PLACES_KEY");
  if (noKey) return noKey;

  const params = new URLSearchParams({
    input,
    types: "(cities)",
    key: process.env.PLACES_KEY,
  });

  try {
    const res = await fetch(
      `https://maps.googleapis.com/maps/api/place/autocomplete/json?${params}`,
      { next: { revalidate: 86400 } },
    );
    const data = await res.json();

    if (data.status && data.status !== "OK" && data.status !== "ZERO_RESULTS") {
      console.error("[Places API]", data.status, data.error_message ?? "");
      return apiError("Place search failed", 502, { predictions: [] });
    }
    return Response.json({ predictions: data.predictions ?? [] });
  } catch (err) {
    console.error("[Places API]", err);
    return apiError("Place search unreachable", 502, { predictions: [] });
  }
}

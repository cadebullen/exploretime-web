// GET /api/place-photo?name=places/…/photos/…&w=400   (Places API New)
// GET /api/place-photo?ref=<photo_reference>&w=400      (older Places API)
// Proxies a Google Places photo so the API key stays on the server.
import { intParam, missingEnv, rateLimit } from "@/lib/api";

export async function GET(request) {
  // Pages show many photos at once, so this limit is generous.
  const limited = await rateLimit(request, "place-photo", { limit: 300 });
  if (limited) return limited;

  const { searchParams } = new URL(request.url);
  const name = searchParams.get("name");
  const ref = searchParams.get("ref");
  // Places (New) serves up to 4800px; 2400 covers a full-width hero on a
  // large high-density screen without very heavy downloads.
  const width = intParam(searchParams.get("w"), { min: 50, max: 2400, fallback: 400 });

  const noKey = missingEnv("PLACES_KEY");
  if (noKey) return noKey;
  const key = process.env.PLACES_KEY;

  let url;
  if (name && /^places\/[A-Za-z0-9_-]+\/photos\/[A-Za-z0-9_-]+$/.test(name)) {
    url = `https://places.googleapis.com/v1/${name}/media?maxWidthPx=${width}&key=${key}`;
  } else if (ref && /^[A-Za-z0-9_-]{10,1000}$/.test(ref)) {
    url = `https://maps.googleapis.com/maps/api/place/photo?maxwidth=${width}&photo_reference=${encodeURIComponent(ref)}&key=${key}`;
  } else {
    return new Response("Missing or invalid 'name' / 'ref'", { status: 400 });
  }

  try {
    const res = await fetch(url, { next: { revalidate: 604800 } });
    if (!res.ok) {
      // Don't pass Google's auth/quota statuses through as-is.
      return new Response("Photo not found", { status: res.status === 404 ? 404 : 502 });
    }
    return new Response(await res.arrayBuffer(), {
      headers: {
        "Content-Type": res.headers.get("content-type") ?? "image/jpeg",
        "Cache-Control": "public, max-age=604800, immutable",
      },
    });
  } catch (err) {
    console.error("[Place photo]", err);
    return new Response("Photo fetch failed", { status: 502 });
  }
}

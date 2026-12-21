import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { req, mockFetch } from "../helpers";
import { clearServerCache } from "@/lib/serverCache";

beforeEach(() => {
  // Routes cache Google answers in memory; start each test fresh.
  clearServerCache();
  process.env.PLACES_KEY = "test-places";
  process.env.WEATHER_API_KEY = "test-weather";
  process.env.FXRATES_CURRENCY_CONVERTOR_API_KEY = "test-fx";
});
afterEach(() => vi.unstubAllGlobals());

describe("/api/currency", async () => {
  const { GET } = await import("@/app/api/currency/route");

  it("rejects codes that could inject query params", async () => {
    const f = mockFetch(() => ({}));
    const res = await GET(req("/api/currency?from=USD&to=EUR%26api_key%3Dx"));
    expect(res.status).toBe(400);
    expect(f).not.toHaveBeenCalled();
  });

  it("returns the rate", async () => {
    mockFetch(() => ({ success: true, rates: { EUR: 0.9 } }));
    const res = await GET(req("/api/currency?from=usd&to=eur"));
    expect(await res.json()).toEqual({ from: "USD", to: "EUR", rate: 0.9 });
  });

  it("skips the upstream call for same currency", async () => {
    const f = mockFetch(() => ({}));
    const res = await GET(req("/api/currency?from=EUR&to=EUR"));
    expect((await res.json()).rate).toBe(1);
    expect(f).not.toHaveBeenCalled();
  });

  it("returns 500 without leaking the env name when the key is missing", async () => {
    delete process.env.FXRATES_CURRENCY_CONVERTOR_API_KEY;
    mockFetch(() => ({}));
    const res = await GET(req("/api/currency?to=EUR"));
    expect(res.status).toBe(500);
  });

  it("rate-limits a single client", async () => {
    mockFetch(() => ({ success: true, rates: { EUR: 0.9 } }));
    let last;
    for (let i = 0; i < 31; i++) last = await GET(req("/api/currency?to=EUR", {}, "9.9.9.9"));
    expect(last.status).toBe(429);
  });
});

describe("/api/places", async () => {
  const { GET } = await import("@/app/api/places/route");

  it("survives the upstream being down", async () => {
    mockFetch(() => {
      throw new Error("network");
    });
    const res = await GET(req("/api/places?input=lisbon"));
    expect(res.status).toBe(502);
    expect((await res.json()).predictions).toEqual([]);
  });
});

describe("/api/weather", async () => {
  const { GET } = await import("@/app/api/weather/route");

  it("sends a sane day count for junk input", async () => {
    const f = mockFetch(() => ({ error: { code: 1006, message: "No location" } }));
    const res = await GET(req("/api/weather?city=Lisbon&days=abc"));
    expect(res.status).toBe(404);
    expect(f.mock.calls[0][0]).toContain("days=10");
  });
});

describe("/api/place-photo", async () => {
  const { GET } = await import("@/app/api/place-photo/route");

  it("rejects photo names that would add query params", async () => {
    const f = mockFetch(() => ({}));
    const res = await GET(req(`/api/place-photo?name=${encodeURIComponent("places/a/photos/b?x=1")}`));
    expect(res.status).toBe(400);
    expect(f).not.toHaveBeenCalled();
  });

  it("clamps a negative width", async () => {
    const f = mockFetch(() => new Response("img", { headers: { "content-type": "image/jpeg" } }));
    await GET(req("/api/place-photo?name=places/abc/photos/def&w=-5"));
    expect(f.mock.calls[0][0]).toContain("maxWidthPx=50");
  });
});

describe("/api/recommendations", async () => {
  const { GET } = await import("@/app/api/recommendations/route");

  it("ignores interest ids that are Object.prototype keys", async () => {
    const f = mockFetch((url) =>
      url.includes("searchText") ? { places: [] } : { result: null },
    );
    const res = await GET(req("/api/recommendations?city=Lisbon&interests=toString,constructor"));
    expect(res.status).toBe(200);
    for (const [, init] of f.mock.calls) {
      if (init?.body) expect(init.body).not.toContain("undefined");
    }
  });

  it("base=0 runs only the interest searches", async () => {
    const { clearServerCache } = await import("@/lib/serverCache");
    clearServerCache();
    const queries = [];
    mockFetch((url, init) => {
      if (url.includes("searchText")) queries.push(JSON.parse(init.body).textQuery);
      return { places: [] };
    });
    expect((await GET(req("/api/recommendations?city=Lisbon&interests=spa&base=0"))).status).toBe(200);
    expect(queries).toHaveLength(1);
    expect((await GET(req("/api/recommendations?city=Lisbon&base=0"))).status).toBe(400);
  });

  it("hides Google's error text from the client", async () => {
    mockFetch(() => Response.json({ error: { message: "API key AIza... invalid" } }, { status: 403 }));
    const res = await GET(req("/api/recommendations?city=Lisbon"));
    expect(res.status).toBe(502);
    expect(JSON.stringify(await res.json())).not.toContain("AIza");
  });
});

describe("/api/route", async () => {
  const { POST } = await import("@/app/api/route/route");
  const post = (body) =>
    POST(req("/api/route", { method: "POST", body: JSON.stringify(body) }));

  it("rejects a bad stop instead of shifting the legs", async () => {
    const f = mockFetch(() => ({}));
    const res = await post({ stops: [{ lat: 1, lng: 1 }, { lat: "x", lng: 2 }, { lat: 3, lng: 3 }] });
    expect(res.status).toBe(400);
    expect(f).not.toHaveBeenCalled();
  });

  it("returns no legs for a single stop", async () => {
    const res = await post({ stops: [{ lat: 1, lng: 1 }] });
    expect(await res.json()).toEqual({ legs: [] });
  });

  it("walks short legs", async () => {
    mockFetch(() => ({
      routes: [{ legs: [{ duration: "300s", distanceMeters: 400, polyline: { encodedPolyline: "p" } }] }],
    }));
    const res = await post({ stops: [{ lat: 1, lng: 1 }, { lat: 1.001, lng: 1 }] });
    const { legs } = await res.json();
    expect(legs[0]).toMatchObject({ mode: "WALK", durationSec: 300, auto: true });
  });
});

describe("/api/trip-weather", async () => {
  const { GET } = await import("@/app/api/trip-weather/route");

  it("rejects impossible dates", async () => {
    const res = await GET(req("/api/trip-weather?placeId=ChIJO_PkYRozGQ0R0DaQ5L3rAAQ&start=2026-02-30&end=2026-03-02"));
    expect(res.status).toBe(400);
  });
});

describe("/api/recommendations: dietary needs and step-free access", async () => {
  const { GET } = await import("@/app/api/recommendations/route");
  const { clearServerCache } = await import("@/lib/serverCache");
  const place = (id, entrance) => ({
    id, displayName: { text: id }, location: { latitude: 38.7, longitude: -9.1 },
    accessibilityOptions: entrance === undefined ? undefined : { wheelchairAccessibleEntrance: entrance },
  });

  it("steers food searches and adds one search per need", async () => {
    clearServerCache();
    const queries = [];
    mockFetch((url, init) => {
      if (!url.includes("searchText")) return { result: null };
      const q = JSON.parse(init.body).textQuery;
      queries.push(q);
      if (q.startsWith("vegan restaurants")) return { places: [place("v1", true), place("both", null)] };
      if (q.startsWith("halal restaurants")) return { places: [place("both", null)] };
      return { places: [] };
    });
    const res = await GET(req("/api/recommendations?city=Lisbon&diets=vegan,halal,bogus"));
    const { places } = await res.json();
    expect(queries).toContain("vegan breakfast and brunch in Lisbon");
    expect(queries).toContain("vegan restaurants in Lisbon");
    expect(queries).toContain("halal restaurants in Lisbon");
    expect(queries).toContain("top tourist attractions in Lisbon"); // non-food untouched
    expect(queries.some((q) => q.includes("bogus"))).toBe(false);
    expect(places.find((p) => p.id === "both").diets.sort()).toEqual(["halal", "vegan"]);
    expect(places.find((p) => p.id === "v1").accessibility.entrance).toBe(true);
  });

  it("step-free leaves out places known to have steps, keeps unknown ones", async () => {
    clearServerCache();
    mockFetch((url) =>
      url.includes("searchText") ? { places: [place("ok", true), place("steps", false), place("unknown")] } : { result: null });
    const { places } = await (await GET(req("/api/recommendations?city=Porto&access=step_free"))).json();
    const ids = places.map((p) => p.id).sort();
    expect(ids).toEqual(["ok", "unknown"]);
    expect(places.find((p) => p.id === "unknown").accessibility.entrance).toBeNull();
  });
});

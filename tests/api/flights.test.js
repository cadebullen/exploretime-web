import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearServerCache } from "@/lib/serverCache";
import { req, mockFetch } from "../helpers";

beforeEach(() => {
  clearServerCache();
  process.env.TRAVELPAYOUTS_TOKEN = "tp-test";
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("flightSearchLinks", async () => {
  const { flightSearchLinks } = await import("@/lib/flightLinks");

  it("builds a link for each booking site", () => {
    const links = flightSearchLinks({ from: "nyc", to: "LIS", depart: "2027-01-10", ret: "2027-01-17", adults: 2 });
    const by = Object.fromEntries(links.map((l) => [l.id, l.url]));
    expect(links.map((l) => l.id)).toEqual(["google", "skyscanner", "kayak", "aviasales"]);
    expect(by.skyscanner).toBe("https://www.skyscanner.com/transport/flights/nyc/lis/270110/270117/?adultsv2=2");
    expect(by.kayak).toBe("https://www.kayak.com/flights/NYC-LIS/2027-01-10/2027-01-17/2adults");
    expect(by.aviasales).toBe("https://www.aviasales.com/search/NYC1001LIS17012");
    expect(decodeURIComponent(by.google)).toContain("Flights from NYC to LIS on 2027-01-10 through 2027-01-17 for 2 adults");
  });

  it("handles one-way and ignores a return before departure", () => {
    const one = flightSearchLinks({ from: "NYC", to: "LIS", depart: "2027-01-10", ret: "2027-01-01" });
    expect(one.find((l) => l.id === "aviasales").url).toBe("https://www.aviasales.com/search/NYC1001LIS1");
    expect(one.find((l) => l.id === "kayak").url).toBe("https://www.kayak.com/flights/NYC-LIS/2027-01-10");
  });

  it("returns nothing for incomplete input", () => {
    expect(flightSearchLinks({ from: "New York", to: "LIS", depart: "2027-01-10" })).toEqual([]);
    expect(flightSearchLinks({ from: "NYC", to: "LIS" })).toEqual([]);
  });

  it("adds the partner id to Aviasales links when set", async () => {
    vi.stubEnv("NEXT_PUBLIC_TRAVELPAYOUTS_MARKER", "123456");
    vi.resetModules();
    const { flightSearchLinks: withId, withMarker } = await import("@/lib/flightLinks");
    const url = withId({ from: "NYC", to: "LIS", depart: "2027-01-10" }).find((l) => l.id === "aviasales").url;
    expect(url).toBe("https://www.aviasales.com/search/NYC1001LIS1?marker=123456");
    expect(withMarker("/search/MAD2807BCN26081?t=x")).toBe("https://www.aviasales.com/search/MAD2807BCN26081?t=x&marker=123456");
  });
});

describe("/api/flights/places", () => {
  it("returns cities and airports with their codes", async () => {
    const f = mockFetch(() => [
      { type: "city", code: "LON", name: "London", country_name: "United Kingdom" },
      { type: "airport", code: "LHR", name: "Heathrow", city_name: "London", country_name: "United Kingdom" },
      { type: "airport", code: "bad", name: "Junk" },
    ]);
    const { GET } = await import("@/app/api/flights/places/route");
    const res = await GET(req("/api/flights/places?term=lond"));
    const { places } = await res.json();
    expect(places).toEqual([
      { type: "city", code: "LON", name: "London", city: "London", country: "United Kingdom" },
      { type: "airport", code: "LHR", name: "Heathrow", city: "London", country: "United Kingdom" },
    ]);
    expect(f.mock.calls[0][0]).toContain("types%5B%5D=city");
  });

  it("skips the upstream call for short input and survives an outage", async () => {
    const f = mockFetch(() => {
      throw new Error("down");
    });
    const { GET } = await import("@/app/api/flights/places/route");
    expect(await (await GET(req("/api/flights/places?term=l"))).json()).toEqual({ places: [] });
    expect(f).not.toHaveBeenCalled();
    const res = await GET(req("/api/flights/places?term=lisbon"));
    expect(res.status).toBe(502);
  });
});

describe("/api/flights/prices", () => {
  const url = "/api/flights/prices?origin=nyc&destination=LIS&depart=2027-01-10&return=2027-01-17&adults=2";
  const fare = {
    price: 412, airline: "TP", flight_number: 202, origin_airport: "JFK", destination_airport: "LIS",
    departure_at: "2027-01-10T18:30:00-05:00", return_at: "2027-01-17T11:00:00+00:00",
    transfers: 0, return_transfers: 0, duration: 820, link: "/search/JFK1001LIS17011?t=abc",
  };

  it("validates input before calling anything", async () => {
    const f = mockFetch(() => ({}));
    const { GET } = await import("@/app/api/flights/prices/route");
    expect((await GET(req("/api/flights/prices?origin=NYC&destination=NYC&depart=2027-01-10"))).status).toBe(400);
    expect((await GET(req("/api/flights/prices?origin=New+York&destination=LIS&depart=2027-01-10"))).status).toBe(400);
    expect((await GET(req("/api/flights/prices?origin=NYC&destination=LIS&depart=2027-02-30"))).status).toBe(400);
    expect((await GET(req("/api/flights/prices?origin=NYC&destination=LIS&depart=2027-01-10&return=2027-01-01"))).status).toBe(400);
    expect(f).not.toHaveBeenCalled();
  });

  it("still returns booking links when fares aren't set up", async () => {
    delete process.env.TRAVELPAYOUTS_TOKEN;
    const f = mockFetch(() => ({}));
    const { GET } = await import("@/app/api/flights/prices/route");
    const body = await (await GET(req(url))).json();
    expect(body.configured).toBe(false);
    expect(body.links).toHaveLength(4);
    expect(f).not.toHaveBeenCalled();
  });

  it("returns cheapest fares with booking links, token in a header", async () => {
    const f = mockFetch(() => ({ success: true, data: [fare] }));
    const { GET } = await import("@/app/api/flights/prices/route");
    const body = await (await GET(req(url))).json();
    expect(body).toMatchObject({ configured: true, exact: true });
    expect(body.fares[0]).toMatchObject({
      price: 412, currency: "USD", airline: "TP", flightNumber: "202", origin: "JFK",
      transfers: 0, url: "https://www.aviasales.com/search/JFK1001LIS17011?t=abc",
    });
    const [calledUrl, init] = f.mock.calls[0];
    expect(calledUrl).toContain("departure_at=2027-01-10");
    expect(calledUrl).toContain("market=us");
    expect(calledUrl).not.toContain("tp-test");
    expect(init.headers["X-Access-Token"]).toBe("tp-test");
  });

  it("falls back to the cheapest in those months when the exact days have nothing", async () => {
    const f = mockFetch((u) => ({ success: true, data: u.includes("departure_at=2027-01-10") ? [] : [fare] }));
    const { GET } = await import("@/app/api/flights/prices/route");
    const body = await (await GET(req(url))).json();
    expect(body.exact).toBe(false);
    expect(body.fares).toHaveLength(1);
    expect(f.mock.calls[1][0]).toContain("departure_at=2027-01&");
  });

  it("keeps the links when the fare service fails", async () => {
    mockFetch(() => Response.json({ success: false, error: "Unauthorized" }, { status: 401 }));
    const { GET } = await import("@/app/api/flights/prices/route");
    const res = await GET(req(url));
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.links).toHaveLength(4);
    expect(body.fares).toEqual([]);
    expect(JSON.stringify(body)).not.toContain("Unauthorized");
  });
});

describe("/api/flights/months", () => {
  it("returns the cheapest fare per month, in order", async () => {
    mockFetch(() => ({
      success: true,
      data: {
        "2027-03": { price: 380, departure_at: "2027-03-04T10:00:00Z", link: "/search/a" },
        "2027-01": { price: 455, departure_at: "2027-01-12T10:00:00Z", link: "/search/b" },
        junk: { price: 1 },
      },
    }));
    const { GET } = await import("@/app/api/flights/months/route");
    const body = await (await GET(req("/api/flights/months?origin=NYC&destination=LIS"))).json();
    expect(body.months.map((m) => [m.month, m.price])).toEqual([["2027-01", 455], ["2027-03", 380]]);
  });

  it("reports when fares aren't set up", async () => {
    delete process.env.TRAVELPAYOUTS_TOKEN;
    const { GET } = await import("@/app/api/flights/months/route");
    expect(await (await GET(req("/api/flights/months?origin=NYC&destination=LIS"))).json()).toEqual({ configured: false, months: [] });
  });
});

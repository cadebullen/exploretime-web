import { beforeEach, describe, expect, it } from "vitest";
import {
  _resetRateLimits,
  intParam,
  isIsoDate,
  isPlaceId,
  missingEnv,
  rateLimit,
} from "@/lib/api";
import { req } from "./helpers";

describe("rateLimit", () => {
  beforeEach(() => _resetRateLimits());

  it("allows up to the limit, then returns 429 with Retry-After", async () => {
    const r = () => req("/x", {}, "1.2.3.4");
    expect(await rateLimit(r(), "b", { limit: 2 })).toBeNull();
    expect(await rateLimit(r(), "b", { limit: 2 })).toBeNull();
    const blocked = await rateLimit(r(), "b", { limit: 2 });
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get("Retry-After"))).toBeGreaterThan(0);
  });

  it("counts each IP and bucket separately", async () => {
    expect(await rateLimit(req("/x", {}, "a"), "one", { limit: 1 })).toBeNull();
    expect(await rateLimit(req("/x", {}, "b"), "one", { limit: 1 })).toBeNull();
    expect(await rateLimit(req("/x", {}, "a"), "two", { limit: 1 })).toBeNull();
    expect(await rateLimit(req("/x", {}, "a"), "one", { limit: 1 })).not.toBeNull();
  });
});

describe("input checks", () => {
  it("isIsoDate rejects impossible dates", () => {
    expect(isIsoDate("2026-12-05")).toBe(true);
    expect(isIsoDate("2026-02-31")).toBe(false);
    expect(isIsoDate("2026-1-5")).toBe(false);
    expect(isIsoDate(null)).toBe(false);
  });

  it("intParam clamps and falls back", () => {
    const o = { min: 50, max: 1200, fallback: 400 };
    expect(intParam("800", o)).toBe(800);
    expect(intParam("-5", o)).toBe(50);
    expect(intParam("99999", o)).toBe(1200);
    expect(intParam("abc", o)).toBe(400);
    expect(intParam(null, o)).toBe(400);
  });

  it("isPlaceId accepts Google ids and rejects URL tricks", () => {
    expect(isPlaceId("ChIJO_PkYRozGQ0R0DaQ5L3rAAQ")).toBe(true);
    expect(isPlaceId("abc&key=evil1234")).toBe(false);
    expect(isPlaceId("short")).toBe(false);
  });

  it("missingEnv names nothing to the client", async () => {
    delete process.env.__NOPE__;
    const res = missingEnv("__NOPE__");
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain("__NOPE__");
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { req } from "../helpers";
import { cleanPlan, hashKey } from "@/lib/guestShare";

// A tiny stand-in for the admin (secret key) Supabase client.
function fakeAdmin() {
  const rows = new Map();
  const limits = new Map();
  const db = {
    rows,
    links: [],
    rpc: vi.fn(async (name, a) => {
      if (name !== "hit_rate_limit") throw new Error(name);
      const n = (limits.get(a.p_key) ?? 0) + 1;
      limits.set(a.p_key, n);
      return { data: { allowed: n <= a.p_limit, retry_after: 42 }, error: null };
    }),
    from(table) {
      const where = [];
      let patch = null;
      let insertRow = null;
      const q = {
        insert(v) {
          insertRow = v;
          return q;
        },
        update(v) {
          patch = v;
          return q;
        },
        select() {
          return q;
        },
        eq(c, v) {
          where.push((r) => r[c] === v);
          return q;
        },
        is(c, v) {
          where.push((r) => (r[c] ?? null) === v);
          return q;
        },
        then(resolve) {
          if (table === "trip_share_links") {
            db.links.push(insertRow);
            return resolve({ error: null });
          }
          if (insertRow) {
            rows.set(insertRow.token, { ...insertRow });
            return resolve({ error: null });
          }
          const hit = [...rows.values()].filter((r) => where.every((w) => w(r)));
          hit.forEach((r) => Object.assign(r, patch));
          resolve({ data: hit.map((r) => ({ token: r.token })), error: null });
        },
      };
      return q;
    },
  };
  return db;
}

let admin;
beforeEach(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://x.supabase.co";
  process.env.SUPABASE_SECRET_KEY = "sb_secret_test";
  admin = fakeAdmin();
  vi.doMock("@/lib/supabase/admin", () => ({ getSupabaseAdmin: () => admin }));
});
afterEach(() => {
  vi.resetModules();
  vi.doUnmock("@/lib/supabase/admin");
  vi.doUnmock("@/lib/supabase/server");
});

const plan = {
  trip: { destination: "Lisbon", start_date: "2027-01-10", end_date: "2027-01-12", budget: 900 },
  days: [{ day: "2027-01-10", start_place: { name: "Hotel", note: "door 1234" }, start_time: 540 }],
  items: [{ day: "2027-01-10", position: 0, name: "Castle", place_id: "ChIJa", time_block: "Morning",
    place: { id: "ChIJa", name: "Castle", note: "private", booked: true, rating: 4.6 } }],
  checklist: { passport: true },
};

describe("cleanPlan", () => {
  it("keeps the plan, drops everything private", () => {
    const out = cleanPlan(plan);
    const text = JSON.stringify(out);
    expect(out.items[0].place).toEqual({ id: "ChIJa", name: "Castle", rating: 4.6 });
    expect(out.days[0]).toEqual({ day: "2027-01-10", start_time: 540 });
    for (const secret of ["Hotel", "door 1234", "private", "budget", "checklist", "booked"]) expect(text).not.toContain(secret);
  });
  it("rejects a plan without valid dates", () => {
    expect(() => cleanPlan({ trip: { destination: "X", start_date: "2027-02-30x", end_date: "2027-03-01" } })).toThrow(/dates/);
    expect(() => cleanPlan(null)).toThrow();
  });
});

describe("/api/guest-share", () => {
  const post = async (body, ip) => {
    const { POST } = await import("@/app/api/guest-share/route");
    return POST(req("/api/guest-share", { method: "POST", body: JSON.stringify(body) }, ip));
  };

  it("creates a link, storing only the key's hash and a cleaned plan", async () => {
    const res = await post({ plan });
    const body = await res.json();
    expect(body.token).toMatch(/^[0-9a-f]{32}$/);
    expect(body.manageKey).toMatch(/^[0-9a-f]{48}$/);
    const row = admin.rows.get(body.token);
    expect(row.manage_hash).toBe(hashKey(body.manageKey));
    expect(JSON.stringify(row)).not.toContain(body.manageKey);
    expect(JSON.stringify(row.plan)).not.toContain("door 1234");
  });

  it("refreshes only with the right key", async () => {
    const { token, manageKey } = await (await post({ plan })).json();
    const changed = { ...plan, trip: { ...plan.trip, destination: "Lisbon, Portugal" } };
    expect((await post({ plan: changed, token, manageKey: "0".repeat(48) })).status).toBe(404);
    expect(admin.rows.get(token).plan.trip.destination).toBe("Lisbon");
    expect((await post({ plan: changed, token, manageKey })).status).toBe(200);
    expect(admin.rows.get(token).plan.trip.destination).toBe("Lisbon, Portugal");
  });

  it("turns a link off with the key", async () => {
    const { token, manageKey } = await (await post({ plan })).json();
    const { DELETE } = await import("@/app/api/guest-share/route");
    const res = await DELETE(req("/api/guest-share", { method: "DELETE", body: JSON.stringify({ token, manageKey }) }));
    expect(res.status).toBe(200);
    expect(admin.rows.get(token).revoked_at).toBeTruthy();
  });

  it("rejects bad input and huge bodies", async () => {
    expect((await post({ plan: { trip: {} } })).status).toBe(400);
    expect((await post({ plan, token: "x", manageKey: "y" })).status).toBe(400);
    const { POST } = await import("@/app/api/guest-share/route");
    const res = await POST(req("/api/guest-share", { method: "POST", body: "x".repeat(500_000) }));
    expect(res.status).toBe(413);
  });

  it("limits uploads per visitor, counted in the database", async () => {
    let last;
    for (let i = 0; i < 21; i++) last = await post({ plan }, "7.7.7.7");
    expect(last.status).toBe(429);
    expect(last.headers.get("Retry-After")).toBe("42");
    expect(admin.rpc).toHaveBeenCalledWith("hit_rate_limit", expect.objectContaining({ p_key: expect.stringMatching(/^guest-share:[0-9a-f]{32}$/), p_limit: 20 }));
    expect(JSON.stringify(admin.rpc.mock.calls)).not.toContain("7.7.7.7"); // IPs are stored hashed
  });

  it("says so when the server isn't set up for it", async () => {
    delete process.env.SUPABASE_SECRET_KEY;
    expect((await post({ plan })).status).toBe(500);
  });
});

describe("/api/guest-share/claim", () => {
  async function setup({ user = { id: "u1" }, owns = true } = {}) {
    vi.doMock("@/lib/supabase/server", () => ({
      getCurrentUser: async () => user,
      getSupabaseServer: async () => ({
        from: () => {
          const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: owns ? { id: "trip-1" } : null }) };
          return q;
        },
      }),
    }));
    const { POST: create } = await import("@/app/api/guest-share/route");
    const made = await (await create(req("/api/guest-share", { method: "POST", body: JSON.stringify({ plan }) }))).json();
    const { POST } = await import("@/app/api/guest-share/claim/route");
    const claim = (body) => POST(req("/api/guest-share/claim", { method: "POST", body: JSON.stringify(body) }));
    return { made, claim };
  }

  it("turns the guest link into a live link with the same token", async () => {
    const { made, claim } = await setup();
    const res = await claim({ token: made.token, manageKey: made.manageKey, tripId: "trip-1" });
    expect(res.status).toBe(200);
    expect(admin.links).toEqual([{ token: made.token, trip_id: "trip-1", created_by: "u1" }]);
    expect(admin.rows.get(made.token).claimed_at).toBeTruthy();
  });

  it("needs sign-in, the right key, and your own trip", async () => {
    let s = await setup({ user: null });
    expect((await s.claim({ token: s.made.token, manageKey: s.made.manageKey, tripId: "trip-1" })).status).toBe(401);
    vi.resetModules();
    s = await setup({ owns: false });
    expect((await s.claim({ token: s.made.token, manageKey: s.made.manageKey, tripId: "trip-1" })).status).toBe(404);
    vi.resetModules();
    s = await setup();
    expect((await s.claim({ token: s.made.token, manageKey: "1".repeat(48), tripId: "trip-1" })).status).toBe(404);
    expect(admin.links).toEqual([]);
  });
});

describe("rateLimit", () => {
  it("falls back to memory when the database fails", async () => {
    admin.rpc = vi.fn(async () => ({ data: null, error: { message: "down" } }));
    const { rateLimit, _resetRateLimits } = await import("@/lib/api");
    _resetRateLimits();
    const r = () => req("/x", {}, "9.9.9.9");
    expect(await rateLimit(r(), "b", { limit: 1, shared: true })).toBeNull();
    expect((await rateLimit(r(), "b", { limit: 1, shared: true })).status).toBe(429);
  });

  it("uses memory only, unless shared", async () => {
    const { rateLimit } = await import("@/lib/api");
    await rateLimit(req("/x", {}, "1.1.1.1"), "c", { limit: 5 });
    expect(admin.rpc).not.toHaveBeenCalled();
  });
});

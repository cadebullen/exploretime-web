import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { req } from "../helpers";
import { scrub, scrubPath, fingerprint } from "@/lib/errorLog";

describe("scrubbing", () => {
  it("removes tokens, keys, emails and JWTs", () => {
    const raw = `Failed for ana@example.com on /t/${"a".repeat(32)} key=AIzaSyA1234567890123456789012 sb_secret_abc123 Bearer xyz eyJhbGciOi.eyJzdWIi.sig`;
    const out = scrub(raw, 1000);
    for (const secret of ["ana@example.com", "a".repeat(32), "AIzaSy", "sb_secret_abc123", "Bearer xyz", "eyJhbGciOi"]) {
      expect(out).not.toContain(secret);
    }
  });
  it("keeps only the path of a URL", () => {
    expect(scrubPath(`https://exploretime.app/join/${"b".repeat(32)}?next=/x#y`)).toBe("/join/[id]");
  });
  it("groups the same error from different builds", () => {
    const a = fingerprint("client", "boom", "Error: boom\n    at Plan (/app/page.js:10:5)");
    const b = fingerprint("client", "boom", "Error: boom\n    at Plan (/app/page.js:10:9)");
    const c = fingerprint("client", "boom", "Error: boom\n    at Other (/app/x.js:1:1)");
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a).toHaveLength(40);
  });
});

describe("/api/report-error", () => {
  let rpc;
  beforeEach(() => {
    vi.resetModules(); // the top-level import above cached the real admin client
    process.env.SUPABASE_SECRET_KEY = "sb_secret_test";
    rpc = vi.fn(async () => ({ error: null }));
    vi.doMock("@/lib/supabase/admin", () => ({ getSupabaseAdmin: () => ({ rpc }) }));
  });
  afterEach(() => {
    vi.resetModules();
    vi.doUnmock("@/lib/supabase/admin");
  });

  const post = async (body, ip) => {
    const { POST } = await import("@/app/api/report-error/route");
    return POST(req("/api/report-error", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }, ip));
  };

  it("stores a scrubbed browser error and answers 204", async () => {
    const res = await post({ message: "Cannot read x of undefined (user bob@x.com)", stack: "Error\n    at f (a.js:1:1)", path: "/trips/lisbon/day/1?debug=1", kind: "error" });
    expect(res.status).toBe(204);
    const [name, { p }] = rpc.mock.calls[0];
    expect(name).toBe("record_app_error");
    expect(p.source).toBe("client");
    expect(p.path).toBe("/trips/lisbon/day/1");
    expect(p.message).not.toContain("bob@x.com");
  });

  it("ignores junk and stays quiet when over the limit", async () => {
    expect((await post("not json")).status).toBe(204);
    expect((await post({ nothing: true })).status).toBe(204);
    expect(rpc).not.toHaveBeenCalled();
    for (let i = 0; i < 35; i++) await post({ message: `e${i}` }, "5.5.5.5");
    expect(rpc.mock.calls.length).toBe(30);
  });
});

describe("server errors (instrumentation)", () => {
  afterEach(() => {
    vi.resetModules();
    vi.doUnmock("@/lib/supabase/admin");
    delete process.env.NEXT_RUNTIME;
  });
  it("records the route, not the query string", async () => {
    process.env.SUPABASE_SECRET_KEY = "sb_secret_test";
    process.env.NEXT_RUNTIME = "nodejs";
    vi.resetModules();
    const rpc = vi.fn(async () => ({ error: null }));
    vi.doMock("@/lib/supabase/admin", () => ({ getSupabaseAdmin: () => ({ rpc }) }));
    const { onRequestError } = await import("@/instrumentation");
    await onRequestError(Object.assign(new Error("db down"), { digest: "123" }), { path: "/api/route?token=secret", method: "POST", headers: {} }, { routePath: "/api/route", routeType: "route" });
    const { p } = rpc.mock.calls[0][1];
    expect(p).toMatchObject({ source: "server", message: "db down", path: "/api/route" });
    expect(p.context).toMatchObject({ digest: "123", route: "/api/route", type: "route" });
  });
});

import { afterEach, describe, expect, it, vi } from "vitest";
import { safeNext } from "@/lib/supabase/config";

describe("safeNext (open-redirect guard)", () => {
  it("keeps paths on this site", () => {
    expect(safeNext("/trips/lisbon/day/1")).toBe("/trips/lisbon/day/1");
  });
  it.each(["https://evil.com", "//evil.com", "/\\evil.com", "evil.com", null, undefined])(
    "rejects %s",
    (v) => expect(safeNext(v)).toBe("/trips"),
  );
});

describe("/auth/callback", () => {
  afterEach(() => {
    vi.resetModules();
    vi.doUnmock("@/lib/supabase/server");
  });

  async function load(exchange) {
    vi.doMock("@/lib/supabase/server", () => ({
      getSupabaseServer: async () => ({ auth: { exchangeCodeForSession: exchange } }),
    }));
    return (await import("@/app/auth/callback/route")).GET;
  }

  it("signs in and continues to a safe next path", async () => {
    const exchange = vi.fn(async () => ({ error: null }));
    const GET = await load(exchange);
    const res = await GET(new Request("http://localhost/auth/callback?code=abc&next=/trips/x"));
    expect(exchange).toHaveBeenCalledWith("abc");
    expect(res.headers.get("location")).toBe("http://localhost/trips/x");
  });

  it("never redirects off-site", async () => {
    const GET = await load(async () => ({ error: null }));
    const res = await GET(new Request("http://localhost/auth/callback?code=abc&next=//evil.com"));
    expect(res.headers.get("location")).toBe("http://localhost/trips");
  });

  it("sends failures back to /login with a message", async () => {
    const GET = await load(async () => ({ error: { message: "bad code" } }));
    const res = await GET(new Request("http://localhost/auth/callback?code=old"));
    expect(res.headers.get("location")).toMatch(/^http:\/\/localhost\/login\?error=/);
  });

  it("handles the user cancelling at the provider", async () => {
    const exchange = vi.fn();
    const GET = await load(exchange);
    const res = await GET(new Request("http://localhost/auth/callback?error=access_denied"));
    expect(exchange).not.toHaveBeenCalled();
    expect(res.headers.get("location")).toContain("/login?error=");
  });
});

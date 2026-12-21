import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { req } from "../helpers";

describe("/api/account/delete", () => {
  let deleteUser, user;
  beforeEach(() => {
    vi.resetModules();
    Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: "https://x.supabase.co", SUPABASE_SECRET_KEY: "sb_secret_test" });
    deleteUser = vi.fn(async () => ({ error: null }));
    user = { id: "u1" };
    vi.doMock("@/lib/supabase/admin", () => ({ getSupabaseAdmin: () => ({ auth: { admin: { deleteUser } }, rpc: async () => ({ error: { message: "x" } }) }) }));
    vi.doMock("@/lib/supabase/server", () => ({ getCurrentUser: async () => user }));
  });
  afterEach(() => {
    vi.doUnmock("@/lib/supabase/admin");
    vi.doUnmock("@/lib/supabase/server");
  });
  const post = async (body, headers = {}) => {
    const { POST } = await import("@/app/api/account/delete/route");
    return POST(req("/api/account/delete", { method: "POST", body: JSON.stringify(body), headers }));
  };

  it("deletes the signed-in person's account", async () => {
    const res = await post({ confirm: "delete my account" }, { origin: "http://localhost" });
    expect(res.status).toBe(200);
    expect(deleteUser).toHaveBeenCalledWith("u1");
  });
  it("needs the confirmation, a sign-in and our own site", async () => {
    expect((await post({ confirm: "yes" })).status).toBe(400);
    expect((await post({ confirm: "delete my account" }, { origin: "https://evil.example" })).status).toBe(403);
    user = null;
    expect((await post({ confirm: "delete my account" })).status).toBe(401);
    expect(deleteUser).not.toHaveBeenCalled();
  });
});

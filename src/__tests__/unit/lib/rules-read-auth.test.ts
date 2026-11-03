import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getAdminStatus = vi.fn();
vi.mock("@/lib/admin/auth", () => ({ getAdminStatus: () => getAdminStatus() }));

const { checkRulesReadAuth } = await import("@/lib/admin/rules-read-auth");

function request(authorization?: string): Request {
  return new Request("https://ironlog.test/api/admin/malvern-fc/rules", {
    headers: authorization ? { authorization } : {},
  });
}

const ORIGINAL_TOKEN = process.env.MALVERN_RULES_READ_TOKEN;

beforeEach(() => {
  process.env.MALVERN_RULES_READ_TOKEN = "s3cr3t-token";
  getAdminStatus.mockReset();
});
afterEach(() => {
  process.env.MALVERN_RULES_READ_TOKEN = ORIGINAL_TOKEN;
});

describe("checkRulesReadAuth", () => {
  it("allows the correct bearer token with no session at all", async () => {
    getAdminStatus.mockResolvedValue({ user: null, isAllowlisted: false });
    const result = await checkRulesReadAuth(request("Bearer s3cr3t-token"));
    expect(result.ok).toBe(true);
  });

  it("falls through to the admin session check on a wrong token", async () => {
    getAdminStatus.mockResolvedValue({ user: null, isAllowlisted: false });
    const result = await checkRulesReadAuth(request("Bearer wrong-token"));
    expect(result).toEqual({ ok: false, status: 401 });
  });

  it("falls through to the admin session check when no token is configured", async () => {
    delete process.env.MALVERN_RULES_READ_TOKEN;
    getAdminStatus.mockResolvedValue({ user: { id: "u1", email: "admin@example.com" }, isAllowlisted: true });
    const result = await checkRulesReadAuth(request("Bearer anything"));
    expect(result.ok).toBe(true);
  });

  it("401s when there's no token and no signed-in user", async () => {
    getAdminStatus.mockResolvedValue({ user: null, isAllowlisted: false });
    expect(await checkRulesReadAuth(request())).toEqual({ ok: false, status: 401 });
  });

  it("403s when signed in but not on the admin allowlist", async () => {
    getAdminStatus.mockResolvedValue({ user: { id: "u1", email: "nobody@example.com" }, isAllowlisted: false });
    expect(await checkRulesReadAuth(request())).toEqual({ ok: false, status: 403 });
  });

  it("allows a real admin session with no token presented at all", async () => {
    getAdminStatus.mockResolvedValue({ user: { id: "u1", email: "admin@example.com" }, isAllowlisted: true });
    expect((await checkRulesReadAuth(request())).ok).toBe(true);
  });

  it("isn't fooled by a token that's a prefix or suffix of the real one", async () => {
    getAdminStatus.mockResolvedValue({ user: null, isAllowlisted: false });
    expect((await checkRulesReadAuth(request("Bearer s3cr3t-toke"))).ok).toBe(false);
    expect((await checkRulesReadAuth(request("Bearer xs3cr3t-token"))).ok).toBe(false);
  });
});

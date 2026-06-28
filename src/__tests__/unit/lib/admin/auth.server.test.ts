import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Hoisted mocks so the factory bodies can reference them safely.
const { getUserMock, cookieStore } = vi.hoisted(() => ({
  getUserMock: vi.fn(),
  cookieStore: {
    get: vi.fn(),
    set: vi.fn(),
    getAll: vi.fn(() => []),
  },
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: getUserMock } }),
}));

vi.mock("next/headers", () => ({
  cookies: async () => cookieStore,
}));

import {
  getAdminStatus,
  setElevationCookie,
  signElevation,
  ELEVATION_COOKIE,
} from "@/lib/admin/auth";

const SECRET = "server-test-secret";
const ADMIN_EMAIL = "admin@example.com";
const UID = "33333333-3333-3333-3333-333333333333";

beforeEach(() => {
  vi.clearAllMocks();
  process.env.ADMIN_SESSION_SECRET = SECRET;
  process.env.ADMIN_EMAILS = ADMIN_EMAIL;
  cookieStore.get.mockReturnValue(undefined);
});

afterEach(() => {
  delete process.env.ADMIN_SESSION_SECRET;
  delete process.env.ADMIN_EMAILS;
});

describe("getAdminStatus", () => {
  it("returns an empty status when there is no signed-in user", async () => {
    getUserMock.mockResolvedValue({ data: { user: null } });
    const status = await getAdminStatus();
    expect(status).toEqual({ user: null, isAllowlisted: false, isElevated: false });
    // Never touches the cookie store for anonymous requests.
    expect(cookieStore.get).not.toHaveBeenCalled();
  });

  it("flags a signed-in non-admin as not allowlisted and not elevated", async () => {
    getUserMock.mockResolvedValue({ data: { user: { id: UID, email: "nobody@example.com" } } });
    const status = await getAdminStatus();
    expect(status.user).toEqual({ id: UID, email: "nobody@example.com" });
    expect(status.isAllowlisted).toBe(false);
    expect(status.isElevated).toBe(false);
    expect(cookieStore.get).not.toHaveBeenCalled();
  });

  it("allowlists an admin but stays unelevated without a valid cookie", async () => {
    getUserMock.mockResolvedValue({ data: { user: { id: UID, email: ADMIN_EMAIL } } });
    const status = await getAdminStatus();
    expect(status.isAllowlisted).toBe(true);
    expect(status.isElevated).toBe(false);
    expect(cookieStore.get).toHaveBeenCalledWith(ELEVATION_COOKIE);
  });

  it("elevates an admin presenting a valid elevation cookie bound to their uid", async () => {
    getUserMock.mockResolvedValue({ data: { user: { id: UID, email: ADMIN_EMAIL } } });
    cookieStore.get.mockReturnValue({ value: signElevation(UID, SECRET) });
    const status = await getAdminStatus();
    expect(status.isElevated).toBe(true);
  });

  it("does not elevate when the cookie is valid but bound to a different uid", async () => {
    getUserMock.mockResolvedValue({ data: { user: { id: UID, email: ADMIN_EMAIL } } });
    cookieStore.get.mockReturnValue({ value: signElevation("someone-else", SECRET) });
    const status = await getAdminStatus();
    expect(status.isElevated).toBe(false);
  });
});

describe("setElevationCookie", () => {
  it("writes a signed, http-only elevation cookie", async () => {
    await setElevationCookie(UID);
    expect(cookieStore.set).toHaveBeenCalledTimes(1);
    const [name, value, options] = cookieStore.set.mock.calls[0];
    expect(name).toBe(ELEVATION_COOKIE);
    expect(typeof value).toBe("string");
    expect(value.split(".")).toHaveLength(2);
    expect(options).toMatchObject({ httpOnly: true, sameSite: "lax", path: "/" });
  });

  it("throws when the elevation secret is not configured", async () => {
    delete process.env.ADMIN_SESSION_SECRET;
    await expect(setElevationCookie(UID)).rejects.toThrow("ADMIN_SESSION_SECRET");
  });
});

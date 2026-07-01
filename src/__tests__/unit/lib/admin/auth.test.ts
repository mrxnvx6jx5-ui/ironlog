import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { authMock, currentUserMock } = vi.hoisted(() => ({
  authMock: vi.fn(),
  currentUserMock: vi.fn(),
}));

vi.mock("@clerk/nextjs/server", () => ({
  auth: authMock,
  currentUser: currentUserMock,
}));

import { parseAdminEmails, isAdminEmail, getAdminStatus } from "@/lib/admin/auth";

describe("parseAdminEmails", () => {
  it("returns an empty array for missing input", () => {
    expect(parseAdminEmails(undefined)).toEqual([]);
    expect(parseAdminEmails(null)).toEqual([]);
    expect(parseAdminEmails("")).toEqual([]);
  });

  it("splits, trims, lowercases and drops blanks", () => {
    expect(parseAdminEmails("  Admin@Example.com , two@x.io ,, ")).toEqual([
      "admin@example.com",
      "two@x.io",
    ]);
  });
});

describe("isAdminEmail", () => {
  const raw = "admin@example.com, owner@team.io";

  it("matches case-insensitively and ignores surrounding whitespace", () => {
    expect(isAdminEmail("ADMIN@example.com", raw)).toBe(true);
    expect(isAdminEmail("  owner@team.io ", raw)).toBe(true);
  });

  it("rejects non-allowlisted, empty, or missing emails", () => {
    expect(isAdminEmail("stranger@example.com", raw)).toBe(false);
    expect(isAdminEmail("", raw)).toBe(false);
    expect(isAdminEmail(null, raw)).toBe(false);
    expect(isAdminEmail(undefined, raw)).toBe(false);
    expect(isAdminEmail("admin@example.com", undefined)).toBe(false);
  });
});

describe("getAdminStatus", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.ADMIN_EMAILS = "admin@example.com";
  });

  afterEach(() => {
    delete process.env.ADMIN_EMAILS;
  });

  it("returns an empty status when no Clerk user is signed in", async () => {
    authMock.mockResolvedValue({ userId: null });
    const status = await getAdminStatus();
    expect(status).toEqual({ user: null, isAllowlisted: false });
    expect(currentUserMock).not.toHaveBeenCalled();
  });

  it("allowlists a signed-in admin by their primary email", async () => {
    authMock.mockResolvedValue({ userId: "user_123" });
    currentUserMock.mockResolvedValue({
      primaryEmailAddress: { emailAddress: "ADMIN@example.com" },
    });
    const status = await getAdminStatus();
    expect(status.user).toEqual({ id: "user_123", email: "ADMIN@example.com" });
    expect(status.isAllowlisted).toBe(true);
  });

  it("falls back to the first email address when no primary is set", async () => {
    authMock.mockResolvedValue({ userId: "user_123" });
    currentUserMock.mockResolvedValue({
      primaryEmailAddress: null,
      emailAddresses: [{ emailAddress: "admin@example.com" }],
    });
    const status = await getAdminStatus();
    expect(status.isAllowlisted).toBe(true);
  });

  it("does not allowlist a signed-in user whose email is not on the list", async () => {
    authMock.mockResolvedValue({ userId: "user_456" });
    currentUserMock.mockResolvedValue({
      primaryEmailAddress: { emailAddress: "stranger@example.com" },
    });
    const status = await getAdminStatus();
    expect(status.user).toEqual({ id: "user_456", email: "stranger@example.com" });
    expect(status.isAllowlisted).toBe(false);
  });

  it("handles a Clerk user with no email at all", async () => {
    authMock.mockResolvedValue({ userId: "user_789" });
    currentUserMock.mockResolvedValue({});
    const status = await getAdminStatus();
    expect(status.user).toEqual({ id: "user_789", email: null });
    expect(status.isAllowlisted).toBe(false);
  });
});

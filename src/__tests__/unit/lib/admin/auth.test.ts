import {
  parseAdminEmails,
  isAdminEmail,
  signElevation,
  verifyElevation,
  ELEVATION_TTL_MS,
} from "@/lib/admin/auth";

const SECRET = "test-secret-do-not-use-in-prod";
const UID = "11111111-1111-1111-1111-111111111111";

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

describe("signElevation / verifyElevation", () => {
  it("round-trips a valid, unexpired token back to its uid", () => {
    const now = 1_000_000;
    const token = signElevation(UID, SECRET, ELEVATION_TTL_MS, now);
    expect(verifyElevation(token, SECRET, now + 1)).toBe(UID);
  });

  it("returns null once the token has expired", () => {
    const now = 1_000_000;
    const token = signElevation(UID, SECRET, ELEVATION_TTL_MS, now);
    expect(verifyElevation(token, SECRET, now + ELEVATION_TTL_MS + 1)).toBeNull();
  });

  it("returns null for a token signed with a different secret", () => {
    const token = signElevation(UID, SECRET, ELEVATION_TTL_MS, 0);
    expect(verifyElevation(token, "other-secret", 1)).toBeNull();
  });

  it("returns null for a tampered payload", () => {
    const token = signElevation(UID, SECRET, ELEVATION_TTL_MS, 0);
    const [, sig] = token.split(".");
    const forged = signElevation("22222222-2222-2222-2222-222222222222", SECRET, ELEVATION_TTL_MS, 0).split(".")[0];
    expect(verifyElevation(`${forged}.${sig}`, SECRET, 1)).toBeNull();
  });

  it("returns null for malformed or missing tokens", () => {
    expect(verifyElevation(null, SECRET)).toBeNull();
    expect(verifyElevation(undefined, SECRET)).toBeNull();
    expect(verifyElevation("not-a-token", SECRET)).toBeNull();
    expect(verifyElevation("only.one.extra.part", SECRET)).toBeNull();
  });

  it("returns null when the payload is valid base64 but not the expected shape", () => {
    const payload = Buffer.from(JSON.stringify({ foo: "bar" }))
      .toString("base64")
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
    // Re-sign so the signature matches; the shape check should still reject it.
    const crypto = require("crypto");
    const sig = crypto
      .createHmac("sha256", SECRET)
      .update(payload)
      .digest("base64")
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
    expect(verifyElevation(`${payload}.${sig}`, SECRET)).toBeNull();
  });
});

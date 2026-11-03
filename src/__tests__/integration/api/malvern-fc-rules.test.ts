// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDbMock, jsonRequest, readJson } from "./harness";

/**
 * The Malvern FC rules routes: GET (admin session OR MALVERN_RULES_READ_TOKEN
 * — see checkRulesReadAuth), POST/restore (admin session only, append-only —
 * every save is a new row, nothing is ever UPDATEd or DELETEd).
 */

type AdminStatus = { user: { id: string; email: string | null } | null; isAllowlisted: boolean };
let adminStatus: AdminStatus = { user: { id: "admin-1", email: "admin@example.com" }, isAllowlisted: true };
let db = createDbMock();

vi.mock("@/lib/admin/auth", () => ({ getAdminStatus: () => Promise.resolve(adminStatus) }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => db.client }));

const { GET, POST } = await import("@/app/api/admin/malvern-fc/rules/route");
const { GET: GET_VERSIONS } = await import("@/app/api/admin/malvern-fc/rules/versions/route");
const { POST: POST_RESTORE } = await import("@/app/api/admin/malvern-fc/rules/restore/route");

const VALID_CONFIG = {
  session: { durationMinMinutes: 40, durationMaxMinutes: 50, athletesMin: 2, athletesMax: 4, ageRange: "35-50" },
  equipment: [{ id: "rack", name: "Rack", quantity: 1, singleUser: true, requiresRack: false, requires: [], notes: "" }],
  athleteContext: "A group.",
  programmingPrinciples: "- Keep it simple.",
  repeatWindowWeeks: 4,
  model: "claude-opus-5",
  maxTurns: 30,
};

const ORIGINAL_TOKEN = process.env.MALVERN_RULES_READ_TOKEN;

beforeEach(() => {
  adminStatus = { user: { id: "admin-1", email: "admin@example.com" }, isAllowlisted: true };
  db = createDbMock();
  process.env.MALVERN_RULES_READ_TOKEN = "s3cr3t-token";
});

describe("GET /api/admin/malvern-fc/rules", () => {
  it("returns the latest version for an admin session, no token needed", async () => {
    db = createDbMock({ MalvernFcRule: { data: { version: 3, config: VALID_CONFIG, createdAt: "t", createdBy: "x" } } });
    const res = await GET(jsonRequest(undefined, { method: "GET" }));
    expect(res.status).toBe(200);
    expect(await readJson(res)).toMatchObject({ version: 3 });
  });

  it("returns the latest version via the bearer token, with no session at all", async () => {
    adminStatus = { user: null, isAllowlisted: false };
    db = createDbMock({ MalvernFcRule: { data: { version: 2, config: VALID_CONFIG, createdAt: "t", createdBy: "x" } } });
    const req = new Request("https://ironlog.test/api/admin/malvern-fc/rules", {
      headers: { authorization: "Bearer s3cr3t-token" },
    });
    const res = await GET(req);
    expect(res.status).toBe(200);
    expect(await readJson(res)).toMatchObject({ version: 2 });
  });

  it("401s with a wrong token and no session", async () => {
    adminStatus = { user: null, isAllowlisted: false };
    const req = new Request("https://ironlog.test/api/admin/malvern-fc/rules", {
      headers: { authorization: "Bearer wrong" },
    });
    expect((await GET(req)).status).toBe(401);
  });

  it("404s when no rules have ever been saved", async () => {
    db = createDbMock({ MalvernFcRule: { data: null } });
    const res = await GET(jsonRequest(undefined, { method: "GET" }));
    expect(res.status).toBe(404);
  });
});

describe("POST /api/admin/malvern-fc/rules", () => {
  it("inserts at the next version for an admin session", async () => {
    db = createDbMock({
      MalvernFcRule: { data: { version: 5, config: VALID_CONFIG, createdAt: "t", createdBy: "admin@example.com" } },
    });
    const res = await POST(jsonRequest(VALID_CONFIG), undefined);
    expect(res.status).toBe(201);
    const inserted = db.queriesFor("MalvernFcRule").find((q) => q.ops.some((o) => o.method === "insert"));
    expect(inserted).toBeDefined();
  });

  it("refuses an invalid config", async () => {
    const res = await POST(jsonRequest({ ...VALID_CONFIG, maxTurns: 0 }), undefined);
    expect(res.status).toBe(422);
  });

  it("refuses a non-admin session — the bearer token never applies to POST", async () => {
    adminStatus = { user: { id: "u1", email: "nobody@example.com" }, isAllowlisted: false };
    const res = await POST(jsonRequest(VALID_CONFIG), undefined);
    expect(res.status).toBe(403);
  });
});

describe("GET /api/admin/malvern-fc/rules/versions", () => {
  it("lists versions without the full config", async () => {
    db = createDbMock({ MalvernFcRule: { data: [{ version: 2, createdAt: "t2", createdBy: "x" }, { version: 1, createdAt: "t1", createdBy: "seed" }] } });
    const res = await GET_VERSIONS(jsonRequest(undefined, { method: "GET" }), undefined);
    expect(res.status).toBe(200);
    expect(await readJson(res)).toEqual({ versions: [{ version: 2, createdAt: "t2", createdBy: "x" }, { version: 1, createdAt: "t1", createdBy: "seed" }] });
  });

  it("returns one version's full config via ?version=N", async () => {
    db = createDbMock({ MalvernFcRule: { data: { version: 1, config: VALID_CONFIG, createdAt: "t1", createdBy: "seed" } } });
    const res = await GET_VERSIONS(
      jsonRequest(undefined, { method: "GET", url: "https://ironlog.test/api/admin/malvern-fc/rules/versions?version=1" }),
      undefined,
    );
    expect(res.status).toBe(200);
    expect(await readJson(res)).toMatchObject({ version: 1 });
  });

  it("404s on an unknown version", async () => {
    db = createDbMock({ MalvernFcRule: { data: null } });
    const res = await GET_VERSIONS(
      jsonRequest(undefined, { method: "GET", url: "https://ironlog.test/api/admin/malvern-fc/rules/versions?version=99" }),
      undefined,
    );
    expect(res.status).toBe(404);
  });

  it("422s on a malformed version param", async () => {
    const res = await GET_VERSIONS(
      jsonRequest(undefined, { method: "GET", url: "https://ironlog.test/api/admin/malvern-fc/rules/versions?version=nope" }),
      undefined,
    );
    expect(res.status).toBe(422);
  });

  it("requires an admin session — no bearer-token path on this route", async () => {
    adminStatus = { user: null, isAllowlisted: false };
    const res = await GET_VERSIONS(jsonRequest(undefined, { method: "GET" }), undefined);
    expect(res.status).toBe(401);
  });
});

describe("POST /api/admin/malvern-fc/rules/restore", () => {
  it("re-inserts an old version's config as a brand new version", async () => {
    db = createDbMock({
      MalvernFcRule: { data: { version: 4, config: VALID_CONFIG, createdAt: "t", createdBy: "admin@example.com" } },
    });
    const res = await POST_RESTORE(jsonRequest({ version: 1 }), undefined);
    expect(res.status).toBe(201);
    // Never an update/delete — only ever a read then an insert.
    const ops = db.queriesFor("MalvernFcRule").flatMap((q) => q.ops.map((o) => o.method));
    expect(ops).not.toContain("update");
    expect(ops).not.toContain("delete");
  });

  it("404s when the version to restore doesn't exist", async () => {
    db = createDbMock({ MalvernFcRule: { data: null } });
    const res = await POST_RESTORE(jsonRequest({ version: 99 }), undefined);
    expect(res.status).toBe(404);
  });

  it("requires an admin session", async () => {
    adminStatus = { user: null, isAllowlisted: false };
    const res = await POST_RESTORE(jsonRequest({ version: 1 }), undefined);
    expect(res.status).toBe(401);
  });
});

// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDbMock, jsonRequest, readJson } from "./harness";

/**
 * docs/admin-ui.md Step 1: the coaching list's error response (finding #9 —
 * a database failure used to come back as 200 with the error buried in the
 * body, which the screen never read) and the new usual-exercise-types field.
 */

type AdminStatus = { user: { id: string; email: string | null } | null; isAllowlisted: boolean };
let adminStatus: AdminStatus = { user: { id: "admin-1", email: "admin@example.com" }, isAllowlisted: true };
let db = createDbMock();

vi.mock("@/lib/admin/auth", () => ({ getAdminStatus: () => Promise.resolve(adminStatus) }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => db.client }));
vi.mock("@clerk/nextjs/server", () => ({
  clerkClient: () => Promise.resolve({ users: { getUserList: vi.fn().mockResolvedValue({ data: [] }) } }),
}));

const { GET } = await import("@/app/api/admin/coaching/route");

beforeEach(() => {
  adminStatus = { user: { id: "admin-1", email: "admin@example.com" }, isAllowlisted: true };
  db = createDbMock();
});

describe("GET /api/admin/coaching", () => {
  it("returns a real error status when the database read fails, instead of 200 with it buried in the body", async () => {
    db = createDbMock({ UserPreferences: { error: { message: "connection reset" } } });
    const res = await GET(jsonRequest(undefined, { method: "GET" }), undefined);
    expect(res.status).toBe(500);
    expect(await readJson(res)).toEqual({ error: "Internal server error" });
  });

  it("carries each athlete's usual exercise types through, raw ids", async () => {
    db = createDbMock({
      UserPreferences: { data: [{ userId: "u1", trainingTypes: ["yoga", "mobility"] }] },
    });
    const res = await GET(jsonRequest(undefined, { method: "GET" }), undefined);
    expect(res.status).toBe(200);
    const { athletes } = (await readJson(res)) as { athletes: Array<{ trainingTypes: string[] | null }> };
    expect(athletes[0].trainingTypes).toEqual(["yoga", "mobility"]);
  });

  it("reports no saved types as null rather than inventing a default here — the screen decides the fallback", async () => {
    db = createDbMock({ UserPreferences: { data: [{ userId: "u1", trainingTypes: null }] } });
    const res = await GET(jsonRequest(undefined, { method: "GET" }), undefined);
    const { athletes } = (await readJson(res)) as { athletes: Array<{ trainingTypes: string[] | null }> };
    expect(athletes[0].trainingTypes).toBeNull();
  });
});

// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDbMock, jsonRequest, readJson } from "./harness";

/**
 * docs/admin-ui.md Step 1: the user-delete safeguards that only the server
 * can actually enforce — never your own account, and a half-finished delete
 * (the sign-in account already gone, the training data still there) must be
 * retryable rather than stuck.
 */

type AdminStatus = { user: { id: string; email: string | null } | null; isAllowlisted: boolean };
let adminStatus: AdminStatus = { user: { id: "admin-1", email: "admin@example.com" }, isAllowlisted: true };
let db = createDbMock();
let deleteUser = vi.fn().mockResolvedValue({});

vi.mock("@/lib/admin/auth", () => ({ getAdminStatus: () => Promise.resolve(adminStatus) }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => db.client }));
vi.mock("@clerk/nextjs/server", () => ({
  clerkClient: () => Promise.resolve({ users: { getUserList: vi.fn().mockResolvedValue({ data: [] }), deleteUser: (...args: unknown[]) => deleteUser(...args) } }),
}));

const { DELETE } = await import("@/app/api/admin/users/route");

const call = (userId: string) => DELETE(jsonRequest({ userId }, { method: "DELETE" }), undefined);

/** The shape a Clerk "resource not found" throw actually has. */
class MissingClerkUser extends Error {
  status = 404;
}

beforeEach(() => {
  adminStatus = { user: { id: "admin-1", email: "admin@example.com" }, isAllowlisted: true };
  db = createDbMock({ User: { data: null, error: null } });
  deleteUser = vi.fn().mockResolvedValue({});
});

describe("DELETE /api/admin/users", () => {
  it("blocks deleting your own account, before touching the database", async () => {
    const res = await call("admin-1");
    expect(res.status).toBe(400);
    expect(await readJson(res)).toMatchObject({ error: expect.stringContaining("own account") });
    expect(deleteUser).not.toHaveBeenCalled();
    expect(db.queries).toEqual([]);
  });

  it("deletes the sign-in account, then the training data", async () => {
    const res = await call("athlete-1");
    expect(res.status).toBe(200);
    expect(await readJson(res)).toEqual({ deleted: true });
    expect(deleteUser).toHaveBeenCalledWith("athlete-1");
    expect(db.queriesFor("User").some((q) => q.ops.some((o) => o.method === "delete"))).toBe(true);
  });

  it("a half-finished delete (sign-in account already gone) still clears the training data on retry", async () => {
    deleteUser = vi.fn().mockRejectedValue(new MissingClerkUser("not found"));
    const res = await call("athlete-1");
    expect(res.status).toBe(200);
    expect(await readJson(res)).toEqual({ deleted: true });
    expect(db.queriesFor("User").some((q) => q.ops.some((o) => o.method === "delete"))).toBe(true);
  });

  it("stops before touching the training data on any other Clerk failure", async () => {
    deleteUser = vi.fn().mockRejectedValue(new Error("Clerk is unreachable"));
    const res = await call("athlete-1");
    expect(res.status).toBe(500);
    expect(db.queriesFor("User").some((q) => q.ops.some((o) => o.method === "delete"))).toBe(false);
  });

  it("reports a failed data delete rather than claiming success", async () => {
    db = createDbMock({ User: { error: { message: "fk violation" } } });
    const res = await call("athlete-1");
    expect(res.status).toBe(500);
  });

  it("rejects a malformed body", async () => {
    const res = await DELETE(jsonRequest({}, { method: "DELETE" }), undefined);
    expect(res.status).toBe(422);
  });
});

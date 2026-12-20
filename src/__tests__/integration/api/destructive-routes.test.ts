// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDbMock, jsonRequest, readJson, TEST_USER_ID } from "./harness";

/**
 * The routes that destroy data.
 *
 * The generic scoping suite only reaches GET handlers — a write needs a valid
 * body to get past validation. These are covered by hand because an unscoped
 * DELETE is the worst failure this codebase can have: the service-role client
 * bypasses RLS, so `delete()` without `.eq("userId", …)` empties the table for
 * every athlete, not just the one who asked.
 */

let currentUserId: string | null = TEST_USER_ID;
let db = createDbMock();

vi.mock("@clerk/nextjs/server", () => ({
  auth: () => Promise.resolve({ userId: currentUserId }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => db.client,
}));

const history = await import("@/app/api/history/route");
const feedback = await import("@/app/api/feedback/route");

// These routes take no body and no params, but authedRoute wraps them in Next's
// (request, context) signature, so the calls still have to supply both.
const wipeHistory = () => history.DELETE(jsonRequest(undefined, { method: "DELETE" }), undefined);
const readHistory = () => history.GET(jsonRequest(undefined, { method: "GET" }), undefined);

/** Every delete in the recorded chain, with whether it was scoped to the user. */
function deletes() {
  return db.queries
    .filter((q) => q.ops.some((op) => op.method === "delete"))
    .map((q) => ({
      table: q.table,
      scoped: q.ops.some(
        (op) => op.method === "eq" && op.args[0] === "userId" && op.args[1] === TEST_USER_ID,
      ),
    }));
}

beforeEach(() => {
  currentUserId = TEST_USER_ID;
  db = createDbMock();
});

describe("DELETE /api/history", () => {
  it("scopes every delete to the signed-in athlete", async () => {
    await wipeHistory();
    const issued = deletes();
    expect(issued.length).toBeGreaterThan(0);
    for (const d of issued) {
      expect(d.scoped, `DELETE on ${d.table} was not scoped to userId`).toBe(true);
    }
  });

  it("deletes feedback before logs, because the feedback FK doesn't cascade", async () => {
    await wipeHistory();
    const order = deletes().map((d) => d.table);
    expect(order.indexOf("TrainingFeedback")).toBeLessThan(order.indexOf("WorkoutLog"));
  });

  it("reports success once both deletes land", async () => {
    const res = await wipeHistory();
    expect(res.status).toBe(200);
    expect(await readJson(res)).toEqual({ deleted: true });
  });

  it("stops at the first failure rather than reporting success", async () => {
    db = createDbMock({ TrainingFeedback: { error: { message: "fk violation" } } });
    const res = await wipeHistory();
    expect(res.status).toBe(500);
    // The real message is logged, not handed to the client — see serverError.
    expect(await readJson(res)).toEqual({ error: "Internal server error" });
    // The second delete must not have run — a half-done wipe is worse than none.
    expect(deletes().map((d) => d.table)).not.toContain("WorkoutLog");
  });

  it("surfaces a failure on the second delete too", async () => {
    db = createDbMock({ WorkoutLog: { error: { message: "deadlock" } } });
    const res = await wipeHistory();
    expect(res.status).toBe(500);
    expect(await readJson(res)).toEqual({ error: "Internal server error" });
  });

  it("deletes nothing at all when signed out", async () => {
    currentUserId = null;
    const res = await wipeHistory();
    expect(res.status).toBe(401);
    expect(db.queries).toEqual([]);
  });
});

describe("GET /api/history", () => {
  it("scopes the read to the signed-in athlete", async () => {
    db = createDbMock({ WorkoutLog: { data: [] } });
    await readHistory();
    expect(db.scopedBy("WorkoutLog", "userId", TEST_USER_ID)).toBe(true);
  });

  it("returns a 500 rather than a partial body when the query fails", async () => {
    db = createDbMock({ WorkoutLog: { error: { message: "timeout" } } });
    expect((await readHistory()).status).toBe(500);
  });
});

describe("POST /api/feedback", () => {
  const valid = {
    energyLevel: 4, sleepQuality: 3, soreness: 2, motivation: 5, perceivedDifficulty: 3,
  };

  it("records feedback against the signed-in athlete, not a client-supplied id", async () => {
    db = createDbMock({ TrainingFeedback: { data: { id: "fb1" } } });
    // A malicious client tries to attribute the row to someone else.
    const res = await feedback.POST(jsonRequest({ ...valid, userId: "user_someone_else" }), undefined);

    expect(res.status).toBe(201);
    const insert = db.queriesFor("TrainingFeedback")[0].ops.find((o) => o.method === "insert");
    expect((insert?.args[0] as { userId: string }).userId).toBe(TEST_USER_ID);
  });

  it("rejects an out-of-range score with 422 and writes nothing", async () => {
    const res = await feedback.POST(jsonRequest({ ...valid, energyLevel: 9 }), undefined);
    expect(res.status).toBe(422);
    expect(db.queries).toEqual([]);
  });

  it("rejects a malformed body as invalid input rather than crashing", async () => {
    const res = await feedback.POST(jsonRequest("not json"), undefined);
    expect(res.status).toBe(422);
  });

  it("surfaces a database failure as a 500", async () => {
    db = createDbMock({ TrainingFeedback: { error: { message: "insert failed" } } });
    const res = await feedback.POST(jsonRequest(valid), undefined);
    expect(res.status).toBe(500);
    expect(await readJson(res)).toEqual({ error: "Internal server error" });
  });
});

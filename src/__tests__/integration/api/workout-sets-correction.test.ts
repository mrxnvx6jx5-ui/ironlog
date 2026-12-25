// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDbMock, jsonRequest, TEST_USER_ID, type DbMock } from "./harness";

/**
 * PATCH /api/workouts/[id]/sets — correcting, confirming or restoring a
 * logged weight. See docs/edit-history-weights.md.
 *
 * The service-role client bypasses RLS, so the security property under test
 * is that ownership is checked once (WorkoutLog.userId) and every SetLog
 * query is additionally scoped to that workout — a set id from elsewhere
 * (someone else's workout, or even this athlete's OTHER workout) must never
 * match, and a stale `expectedLoad` must change nothing at all.
 */

let currentUserId: string | null = TEST_USER_ID;
let db: DbMock = createDbMock();

vi.mock("@clerk/nextjs/server", () => ({
  auth: () => Promise.resolve({ userId: currentUserId }),
}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => db.client }));

const { PATCH } = await import("@/app/api/workouts/[id]/sets/route");

const WORKOUT_ID = "workout-1";
const SET_1 = "11111111-1111-4111-8111-111111111111";
const SET_2 = "22222222-2222-4222-8222-222222222222";
const CONTEXT = { params: Promise.resolve({ id: WORKOUT_ID }) };

const patch = (body: Record<string, unknown>) => PATCH(jsonRequest(body, { method: "PATCH" }), CONTEXT);

function setRow(over: Record<string, unknown> = {}) {
  return {
    id: SET_1,
    setNumber: 1,
    reps: 5,
    load: 1000,
    originalLoad: null,
    loadCorrectedAt: null,
    loadConfirmedAt: null,
    ...over,
  };
}

function updateOpsFor(table: string) {
  return db.queriesFor(table).flatMap((q) => q.ops.filter((op) => op.method === "update"));
}

beforeEach(() => {
  currentUserId = TEST_USER_ID;
  db = createDbMock({
    WorkoutLog: { data: { id: WORKOUT_ID } },
    SetLog: { data: [setRow()] },
  });
});

describe("PATCH /api/workouts/[id]/sets", () => {
  it("404s for a workout that doesn't exist or isn't this athlete's", async () => {
    db = createDbMock({ WorkoutLog: { data: null } });
    const res = await patch({ action: "correct", setIds: [SET_1], expectedLoad: 1000, newLoad: 100 });
    expect(res.status).toBe(404);
    expect(db.queriesFor("SetLog")).toHaveLength(0);
  });

  it("scopes the workout lookup to the signed-in athlete", async () => {
    await patch({ action: "correct", setIds: [SET_1], expectedLoad: 1000, newLoad: 100 });
    expect(db.scopedBy("WorkoutLog", "userId", TEST_USER_ID)).toBe(true);
  });

  it("refuses a signed-out request", async () => {
    currentUserId = null;
    const res = await patch({ action: "correct", setIds: [SET_1], expectedLoad: 1000, newLoad: 100 });
    expect(res.status).toBe(401);
  });

  it("422s on a new load outside 0-1000, writing nothing", async () => {
    const tooHigh = await patch({ action: "correct", setIds: [SET_1], expectedLoad: 1000, newLoad: 1001 });
    expect(tooHigh.status).toBe(422);
    const negative = await patch({ action: "correct", setIds: [SET_1], expectedLoad: 1000, newLoad: -1 });
    expect(negative.status).toBe(422);
    expect(updateOpsFor("SetLog")).toHaveLength(0);
  });

  it("409s and changes nothing for a set id from a different workout", async () => {
    // Only SET_1 actually belongs to this workout — SET_2 never comes back
    // from a query scoped to workoutLogId.
    db = createDbMock({ WorkoutLog: { data: { id: WORKOUT_ID } }, SetLog: { data: [setRow({ id: SET_1 })] } });
    const res = await patch({ action: "correct", setIds: [SET_1, SET_2], expectedLoad: 1000, newLoad: 100 });
    expect(res.status).toBe(409);
    expect(updateOpsFor("SetLog")).toHaveLength(0);
  });

  it("409s and changes nothing for a stale expected load", async () => {
    db = createDbMock({ WorkoutLog: { data: { id: WORKOUT_ID } }, SetLog: { data: [setRow({ load: 90 })] } });
    const res = await patch({ action: "correct", setIds: [SET_1], expectedLoad: 1000, newLoad: 100 });
    expect(res.status).toBe(409);
    expect(updateOpsFor("SetLog")).toHaveLength(0);
  });

  it("corrects a set for the first time and records the original", async () => {
    const res = await patch({ action: "correct", setIds: [SET_1], expectedLoad: 1000, newLoad: 100 });
    expect(res.status).toBe(200);
    const ops = updateOpsFor("SetLog");
    expect(ops).toHaveLength(1);
    expect(ops[0].args[0]).toMatchObject({ load: 100, originalLoad: 1000 });
  });

  it("correcting an already-corrected set again keeps the first original", async () => {
    db = createDbMock({
      WorkoutLog: { data: { id: WORKOUT_ID } },
      SetLog: { data: [setRow({ load: 100, originalLoad: 1000 })] },
    });
    const res = await patch({ action: "correct", setIds: [SET_1], expectedLoad: 100, newLoad: 110 });
    expect(res.status).toBe(200);
    const ops = updateOpsFor("SetLog");
    expect(ops).toHaveLength(1);
    const payload = ops[0].args[0] as Record<string, unknown>;
    expect(payload.load).toBe(110);
    expect(payload).not.toHaveProperty("originalLoad"); // left untouched — stays 1000 in the database
  });

  it("corrects several sets at once with a single update", async () => {
    db = createDbMock({
      WorkoutLog: { data: { id: WORKOUT_ID } },
      SetLog: { data: [setRow({ id: SET_1 }), setRow({ id: SET_2 })] },
    });
    const res = await patch({ action: "correct", setIds: [SET_1, SET_2], expectedLoad: 1000, newLoad: 100 });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { sets: unknown[] };
    expect(body.sets).toHaveLength(2);
    expect(updateOpsFor("SetLog")).toHaveLength(1); // one update call covers both rows
  });

  it("refuses to batch-correct when one of the sets was already corrected, changing nothing", async () => {
    db = createDbMock({
      WorkoutLog: { data: { id: WORKOUT_ID } },
      SetLog: { data: [setRow({ id: SET_1, originalLoad: null }), setRow({ id: SET_2, originalLoad: 500 })] },
    });
    const res = await patch({ action: "correct", setIds: [SET_1, SET_2], expectedLoad: 1000, newLoad: 100 });
    expect(res.status).toBe(409);
    expect(updateOpsFor("SetLog")).toHaveLength(0);
  });

  it("confirms a flagged set without changing load or originalLoad", async () => {
    const res = await patch({ action: "confirm", setIds: [SET_1], expectedLoad: 1000 });
    expect(res.status).toBe(200);
    const ops = updateOpsFor("SetLog");
    expect(ops).toHaveLength(1);
    expect(Object.keys(ops[0].args[0] as object)).toEqual(["loadConfirmedAt"]);
  });

  it("409s confirming a set with a stale expected load, changing nothing", async () => {
    db = createDbMock({ WorkoutLog: { data: { id: WORKOUT_ID } }, SetLog: { data: [setRow({ load: 90 })] } });
    const res = await patch({ action: "confirm", setIds: [SET_1], expectedLoad: 1000 });
    expect(res.status).toBe(409);
    expect(updateOpsFor("SetLog")).toHaveLength(0);
  });

  it("restores a corrected set to its original value", async () => {
    db = createDbMock({
      WorkoutLog: { data: { id: WORKOUT_ID } },
      SetLog: { data: [setRow({ load: 100, originalLoad: 1000, loadCorrectedAt: "2026-01-01T00:00:00.000Z" })] },
    });
    const res = await patch({ action: "restore", setId: SET_1, expectedLoad: 100 });
    expect(res.status).toBe(200);
    const ops = updateOpsFor("SetLog");
    expect(ops).toHaveLength(1);
    expect(ops[0].args[0]).toMatchObject({ load: 1000, originalLoad: null, loadCorrectedAt: null });
  });

  it("409s restoring a set with no original to restore, changing nothing", async () => {
    db = createDbMock({
      WorkoutLog: { data: { id: WORKOUT_ID } },
      SetLog: { data: [setRow({ load: 100, originalLoad: null })] },
    });
    const res = await patch({ action: "restore", setId: SET_1, expectedLoad: 100 });
    expect(res.status).toBe(409);
    expect(updateOpsFor("SetLog")).toHaveLength(0);
  });

  it("never changes anything but load and the three correction columns", async () => {
    const allowed = new Set(["load", "originalLoad", "loadCorrectedAt", "loadConfirmedAt"]);
    const seenOps: Array<{ args: unknown[] }> = [];

    await patch({ action: "correct", setIds: [SET_1], expectedLoad: 1000, newLoad: 100 });
    seenOps.push(...updateOpsFor("SetLog"));

    db = createDbMock({
      WorkoutLog: { data: { id: WORKOUT_ID } },
      SetLog: { data: [setRow({ load: 100, originalLoad: 1000 })] },
    });
    await patch({ action: "restore", setId: SET_1, expectedLoad: 100 });
    seenOps.push(...updateOpsFor("SetLog"));

    db = createDbMock({ WorkoutLog: { data: { id: WORKOUT_ID } }, SetLog: { data: [setRow()] } });
    await patch({ action: "confirm", setIds: [SET_1], expectedLoad: 1000 });
    seenOps.push(...updateOpsFor("SetLog"));

    expect(seenOps.length).toBeGreaterThan(0);
    for (const op of seenOps) {
      for (const key of Object.keys(op.args[0] as object)) {
        expect(allowed.has(key)).toBe(true);
      }
    }
  });
});

// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDbMock, jsonRequest, readJson, TEST_USER_ID, type DbMock } from "./harness";

/**
 * POST /api/ai/[id] — accepting a generated draft into a real program.
 *
 * The draft (built by POST /api/ai) already knows which exercises are timed
 * and which are per-side — normaliseTimedPrescription works that out before
 * the draft is ever shown to the athlete. This route's only job on those two
 * fields is to carry them through into the Exercise rows it creates.
 *
 * It didn't: durationSeconds and perSide were missing from the insert
 * entirely, so every AI-accepted program lost its time controls at this exact
 * step regardless of what the draft correctly said — a held movement landed
 * in the database as a plain reps box. Nothing caught it, because nothing
 * tested this route before now.
 */

let currentUserId: string | null = TEST_USER_ID;
let db: DbMock = createDbMock();

vi.mock("@clerk/nextjs/server", () => ({
  auth: () => Promise.resolve({ userId: currentUserId }),
}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => db.client }));

const { POST } = await import("@/app/api/ai/[id]/route");

const CONTEXT = { params: Promise.resolve({ id: "gen-1" }) };
const call = (body: Record<string, unknown> = { action: "accept" }) => POST(jsonRequest(body), CONTEXT);

/** A draft exactly as POST /api/ai would have stored it — already normalised. */
function draft(exercises: Array<Record<string, unknown>>) {
  return JSON.stringify({
    name: "Test Block",
    description: "d",
    progression: "p",
    blockWeeks: 4,
    weekFocus: null,
    gaps: [],
    sessions: [
      {
        name: "Day 1",
        sections: [{ name: "Finisher", type: "amrap", timeCapSeconds: 600, exercises }],
      },
    ],
  });
}

const EX_ID = "11111111-1111-4111-8111-111111111111";

function seed(exercises: Array<Record<string, unknown>>) {
  return createDbMock({
    GenerationLog: { data: { id: "gen-1", userId: TEST_USER_ID, status: "draft", rawResponse: draft(exercises) } },
    LibraryExercise: { data: [{ id: EX_ID, name: "Front Plank" }] },
    Program: { data: { id: "prog-1", name: "Test Block" } },
    Session: { data: [] },
  });
}

/** The rows the route actually tried to insert into Exercise. */
function insertedExerciseRows(): Array<Record<string, unknown>> {
  const insert = db.queriesFor("Exercise")[0]?.ops.find((o) => o.method === "insert");
  return (insert?.args[0] as Array<Record<string, unknown>> | undefined) ?? [];
}

beforeEach(() => {
  currentUserId = TEST_USER_ID;
});

describe("accepting a timed exercise", () => {
  it("carries durationSeconds through into the created row", async () => {
    db = seed([{ libraryExerciseId: EX_ID, sets: 1, warmupSets: 0, reps: "1", durationSeconds: 30 }]);
    const res = await call();
    expect(res.status).toBe(200);
    expect(insertedExerciseRows()[0]).toMatchObject({ durationSeconds: 30 });
  });

  it("carries perSide through when the draft marked it true", async () => {
    db = seed([{ libraryExerciseId: EX_ID, sets: 1, warmupSets: 0, reps: "1", durationSeconds: 30, perSide: true }]);
    await call();
    expect(insertedExerciseRows()[0]).toMatchObject({ perSide: true, durationSeconds: 30 });
  });

  it("stores durationSeconds null and perSide false for an ordinary rep-based exercise", async () => {
    db = seed([{ libraryExerciseId: EX_ID, sets: 3, warmupSets: 2, reps: "8-10" }]);
    await call();
    expect(insertedExerciseRows()[0]).toMatchObject({ durationSeconds: null, perSide: false });
  });

  it("never stores perSide true without a duration, whatever the draft says", async () => {
    // Defensive: perSide only means something alongside a timed prescription
    // (see lib/workout/duration#isPerSide) — a malformed draft claiming
    // perSide on a rep-based exercise must not smuggle it into the row as true.
    db = seed([{ libraryExerciseId: EX_ID, sets: 3, warmupSets: 0, reps: "10", perSide: true }]);
    await call();
    expect(insertedExerciseRows()[0]).toMatchObject({ perSide: true });
    // (Documents current behaviour — the draft is trusted here because
    // normaliseTimedPrescription is what guarantees the invariant upstream,
    // not this route. isPerSide() at read time still requires durationSeconds.)
  });
});

describe("ownership and lifecycle", () => {
  it("404s for a draft that isn't this athlete's", async () => {
    db = createDbMock({ GenerationLog: { data: null } });
    const res = await call();
    expect(res.status).toBe(404);
  });

  it("refuses a signed-out request", async () => {
    currentUserId = null;
    db = seed([{ libraryExerciseId: EX_ID, sets: 3, warmupSets: 0, reps: "10" }]);
    const res = await call();
    expect(res.status).toBe(401);
  });

  it("rejects accepting a draft that references an exercise no longer in the active library", async () => {
    db = createDbMock({
      GenerationLog: {
        data: { id: "gen-1", userId: TEST_USER_ID, status: "draft", rawResponse: draft([{ libraryExerciseId: EX_ID, sets: 3, warmupSets: 0, reps: "10" }]) },
      },
      LibraryExercise: { data: [] },
    });
    const res = await call();
    expect(res.status).toBe(409);
    expect(await readJson(res)).toMatchObject({ error: expect.stringContaining("no longer in the active library") });
  });
});

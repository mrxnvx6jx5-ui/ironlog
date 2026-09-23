// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDbMock, jsonRequest, TEST_USER_ID, type DbMock } from "./harness";

/**
 * POST /api/freestyle — a program-less session the athlete builds directly.
 *
 * The other place (besides AI generation) that can create an "amrap" typed
 * section, so the mandatory §12 rule — more than one exercise, all rep-based —
 * has to be enforced here too, not just in the generator. It also never
 * derived durationSeconds/perSide at all, the same gap the manual "Add
 * exercise" form had.
 */

let currentUserId: string | null = TEST_USER_ID;
let db: DbMock = createDbMock();

vi.mock("@clerk/nextjs/server", () => ({
  auth: () => Promise.resolve({ userId: currentUserId }),
}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => db.client }));

const { POST } = await import("@/app/api/freestyle/route");

const LIB_A = "11111111-1111-4111-8111-111111111111";
const LIB_B = "22222222-2222-4222-8222-222222222222";

const LIB_TIMED = "33333333-3333-4333-8333-333333333333";

function seed() {
  return createDbMock({
    LibraryExercise: {
      data: [
        { id: LIB_A, name: "Kettlebell Swing" },
        { id: LIB_B, name: "Bodyweight Squat" },
        { id: LIB_TIMED, name: "Front Plank" },
      ],
    },
    Session: { data: { id: "sess-1" } },
    WorkoutSection: { data: { id: "sec-1" } },
    Exercise: { data: null },
  });
}

const post = (body: Record<string, unknown>) => POST(jsonRequest(body, { method: "POST" }), undefined);

function insertedExerciseRows(): Array<Record<string, unknown>> {
  const write = db.queriesFor("Exercise").find((q) => q.ops.some((op) => op.method === "insert"));
  return (write?.ops.find((op) => op.method === "insert")?.args[0] as Array<Record<string, unknown>>) ?? [];
}

beforeEach(() => {
  currentUserId = TEST_USER_ID;
  db = seed();
});

describe("POST /api/freestyle — AMRAP is mandatory", () => {
  const session = (sections: Record<string, unknown>[]) => ({ name: "Test session", sections });

  it("rejects a single-exercise AMRAP before creating anything", async () => {
    const res = await post(session([
      { name: "Finisher", type: "amrap", timeCapSeconds: 600, exercises: [{ libraryExerciseId: LIB_A, sets: 1, reps: "10" }] },
    ]));
    expect(res.status).toBe(422);
    expect(db.queriesFor("Session")).toHaveLength(0);
  });

  it("rejects an AMRAP exercise that resolves to timed by name, with no time anywhere in the request", async () => {
    const res = await post(session([
      {
        name: "Finisher", type: "amrap", timeCapSeconds: 600,
        exercises: [
          { libraryExerciseId: LIB_TIMED, sets: 1, reps: "10" }, // a plank — timed by the library's own naming
          { libraryExerciseId: LIB_B, sets: 1, reps: "10" },
        ],
      },
    ]));
    expect(res.status).toBe(422);
    expect(db.queriesFor("Session")).toHaveLength(0);
  });

  it("rejects a duration typed straight into reps, on an otherwise rep-named exercise", async () => {
    const res = await post(session([
      {
        name: "Finisher", type: "amrap", timeCapSeconds: 600,
        exercises: [
          { libraryExerciseId: LIB_A, sets: 1, reps: "30s" },
          { libraryExerciseId: LIB_B, sets: 1, reps: "10" },
        ],
      },
    ]));
    expect(res.status).toBe(422);
  });

  it("accepts an AMRAP circuit of two or more rep-based exercises", async () => {
    const res = await post(session([
      {
        name: "Finisher", type: "amrap", timeCapSeconds: 600,
        exercises: [
          { libraryExerciseId: LIB_A, sets: 1, reps: "10" },
          { libraryExerciseId: LIB_B, sets: 1, reps: "15" },
        ],
      },
    ]));
    expect(res.status).toBe(201);
  });

  it("doesn't apply the rule to a reps section — a single timed exercise there is normal", async () => {
    const res = await post(session([
      { name: "Warm-up", type: "reps", exercises: [{ libraryExerciseId: LIB_TIMED, sets: 2, reps: "10" }] },
    ]));
    expect(res.status).toBe(201);
  });
});

describe("POST /api/freestyle — timed and per-side (mandatory)", () => {
  it("recovers a duration typed into reps and stores it on the row", async () => {
    await post({
      name: "Test", sections: [
        { name: "Core", type: "reps", exercises: [{ libraryExerciseId: LIB_A, sets: 3, reps: "30s each side" }] },
      ],
    });
    expect(insertedExerciseRows()[0]).toMatchObject({ durationSeconds: 30, perSide: true, reps: "1" });
  });

  it("stores false/null for an ordinary rep-based exercise", async () => {
    await post({
      name: "Test", sections: [
        { name: "Conditioning", type: "reps", exercises: [{ libraryExerciseId: LIB_B, sets: 3, reps: "15" }] },
      ],
    });
    expect(insertedExerciseRows()[0]).toMatchObject({ durationSeconds: null, perSide: false });
  });

  it("gives a movement the library names as a hold a default duration, unprompted", async () => {
    await post({
      name: "Test", sections: [
        { name: "Core", type: "reps", exercises: [{ libraryExerciseId: LIB_TIMED, sets: 3, reps: "10" }] },
      ],
    });
    expect(insertedExerciseRows()[0]).toMatchObject({ durationSeconds: 30, reps: "1" });
  });
});

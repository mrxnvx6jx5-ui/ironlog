// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDbMock, jsonRequest, TEST_USER_ID, type DbMock } from "./harness";

/**
 * POST /api/workouts — the manual "Add exercise" form in the program editor,
 * the path SKILL.md calls "hand-designing" a program.
 *
 * This route never derived durationSeconds or perSide at all — typing "30s"
 * or "30s each side" into the reps field just stored that text verbatim, and
 * the exercise landed in the logger as a reps box with no clock. Same rule as
 * every other way an exercise reaches the database now applies here too (see
 * lib/workout/duration).
 */

let currentUserId: string | null = TEST_USER_ID;
let db: DbMock = createDbMock();

vi.mock("@clerk/nextjs/server", () => ({
  auth: () => Promise.resolve({ userId: currentUserId }),
}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => db.client }));

const { POST } = await import("@/app/api/workouts/route");

const SESSION_ID = "99999999-9999-4999-8999-999999999999";
const LIB_ID = "11111111-1111-4111-8111-111111111111";

function seed(libName: string) {
  return createDbMock({
    Session: { data: { id: SESSION_ID, userId: TEST_USER_ID, programId: null, program: null } },
    LibraryExercise: { data: { id: LIB_ID, name: libName } },
    Exercise: { data: { id: "new-ex" } },
  });
}

const post = (body: Record<string, unknown>) =>
  POST(jsonRequest({ sessionId: SESSION_ID, libraryExerciseId: LIB_ID, sets: 3, reps: "10", ...body }), undefined);

function inserted(): Record<string, unknown> | undefined {
  const write = db.queriesFor("Exercise").find((q) => q.ops.some((op) => op.method === "insert"));
  return write?.ops.find((op) => op.method === "insert")?.args[0] as Record<string, unknown> | undefined;
}

beforeEach(() => {
  currentUserId = TEST_USER_ID;
  db = seed("Front Plank");
});

describe("POST /api/workouts — timed and per-side (mandatory)", () => {
  it("recovers a duration typed into reps and gives it a clock, not a reps box", async () => {
    await post({ reps: "30s" });
    expect(inserted()).toMatchObject({ durationSeconds: 30, reps: "1" });
  });

  it("splits an each-side prescription and records it", async () => {
    await post({ reps: "30s each side" });
    expect(inserted()).toMatchObject({ durationSeconds: 30, perSide: true, reps: "1" });
  });

  it("trusts an explicit durationSeconds over reps text", async () => {
    await post({ reps: "anything", durationSeconds: 40 });
    expect(inserted()).toMatchObject({ durationSeconds: 40, reps: "1" });
  });

  it("defaults a hold the library names, even typed as a plain rep count", async () => {
    await post({ reps: "10" });
    expect(inserted()).toMatchObject({ durationSeconds: 30, reps: "1" });
  });

  it("stores false/null for an ordinary rep-based exercise", async () => {
    db = seed("Bent-Over Dumbbell Row");
    await post({ reps: "8-10" });
    expect(inserted()).toMatchObject({ durationSeconds: null, perSide: false, reps: "8-10" });
  });
});

describe("ownership", () => {
  it("refuses to add to another athlete's session", async () => {
    db = createDbMock({
      Session: { data: { id: SESSION_ID, userId: "user_someone_else", programId: null, program: null } },
    });
    const res = await post({});
    expect(res.status).toBe(404);
    expect(db.queriesFor("Exercise")).toHaveLength(0);
  });
});

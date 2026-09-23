// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDbMock, jsonRequest, TEST_USER_ID } from "./harness";

/**
 * Adding an exercise to an existing session — the route behind both the
 * mid-workout superset partner and a travel-mode stand-in.
 *
 * The prescription fields matter here in a way they didn't before. A stand-in
 * replaces a programmed exercise, so it has to inherit that exercise's warm-up
 * count and role; getting a bare accessory with no ramp in place of a
 * warmed-up main lift is a silently worse session, not an error anyone sees.
 */

let currentUserId: string | null = TEST_USER_ID;
let db = createDbMock();

vi.mock("@clerk/nextjs/server", () => ({
  auth: () => Promise.resolve({ userId: currentUserId }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => db.client,
}));

const { POST } = await import("@/app/api/sessions/[id]/exercises/route");

const SESSION_ID = "session-1";
const LIB_ID = "11111111-1111-4111-8111-111111111111";
const CONTEXT = { params: Promise.resolve({ id: SESSION_ID }) };

const ownedSession = { id: SESSION_ID, userId: TEST_USER_ID, programId: null, program: null };

function mockDb() {
  return createDbMock({
    Session: { data: ownedSession },
    LibraryExercise: { data: { id: LIB_ID, name: "Back Dumbbell Squat" } },
    Exercise: { data: { id: "new-ex", name: "Back Dumbbell Squat" } },
  });
}

const post = (body: unknown) => POST(jsonRequest(body, { method: "POST" }), CONTEXT);

/** The values handed to the insert — what actually lands on the row. */
function inserted() {
  const write = db.queriesFor("Exercise").find((q) => q.ops.some((op) => op.method === "insert"));
  return write?.ops.find((op) => op.method === "insert")?.args[0] as Record<string, unknown> | undefined;
}

beforeEach(() => {
  currentUserId = TEST_USER_ID;
  db = mockDb();
});

describe("POST /api/sessions/[id]/exercises", () => {
  it("carries a stand-in's inherited prescription onto the row", async () => {
    const res = await post({
      libraryExerciseId: LIB_ID,
      sectionId: null,
      reps: "5",
      sets: 4,
      warmupSets: 3,
      restSeconds: 180,
      role: "core",
    });
    expect(res.status).toBe(201);
    expect(inserted()).toMatchObject({
      sets: 4,
      reps: "5",
      warmupSets: 3,
      restSeconds: 180,
      role: "core",
      // Today only — a stand-in must never join the program.
      ephemeral: true,
    });
  });

  it("still defaults to a plain accessory with no ramp, as a bare addition always did", async () => {
    await post({ libraryExerciseId: LIB_ID, reps: "10", sets: 3 });
    expect(inserted()).toMatchObject({ warmupSets: 0, role: "accessory" });
  });

  it("never carries a load target it wasn't given — a stand-in is a different lift", async () => {
    await post({ libraryExerciseId: LIB_ID, reps: "5", sets: 4, warmupSets: 2, role: "core" });
    expect(inserted()).toMatchObject({ loadTarget: null });
  });

  it("rejects a role outside the vocabulary", async () => {
    expect((await post({ libraryExerciseId: LIB_ID, reps: "5", sets: 3, role: "main" })).status).toBe(422);
  });

  it("rejects an implausible warm-up count", async () => {
    expect((await post({ libraryExerciseId: LIB_ID, reps: "5", sets: 3, warmupSets: -1 })).status).toBe(422);
    expect((await post({ libraryExerciseId: LIB_ID, reps: "5", sets: 3, warmupSets: 99 })).status).toBe(422);
  });

  it("refuses to add to another athlete's session", async () => {
    db = createDbMock({ Session: { data: { ...ownedSession, userId: "user_someone_else" } } });
    const res = await post({ libraryExerciseId: LIB_ID, reps: "5", sets: 3 });
    expect(res.status).toBe(404);
    expect(db.queriesFor("Exercise")).toHaveLength(0);
  });

  it("refuses an exercise that isn't in the active library", async () => {
    db = createDbMock({ Session: { data: ownedSession }, LibraryExercise: { data: null } });
    const res = await post({ libraryExerciseId: LIB_ID, reps: "5", sets: 3 });
    expect(res.status).toBe(422);
    expect(db.queriesFor("Exercise")).toHaveLength(0);
  });
});

describe("POST /api/sessions/[id]/exercises — timed and per-side (mandatory)", () => {
  it("stores an explicit duration and rewrites reps to one effort", async () => {
    await post({ libraryExerciseId: LIB_ID, reps: "some text", durationSeconds: 45, sets: 3 });
    expect(inserted()).toMatchObject({ durationSeconds: 45, reps: "1" });
  });

  it("recovers a duration written into reps and sets perSide from the qualifier", async () => {
    await post({ libraryExerciseId: LIB_ID, reps: "30s each side", sets: 3 });
    expect(inserted()).toMatchObject({ durationSeconds: 30, perSide: true, reps: "1" });
  });

  it("stores false/null for an ordinary rep-based addition", async () => {
    await post({ libraryExerciseId: LIB_ID, reps: "10", sets: 3 });
    expect(inserted()).toMatchObject({ durationSeconds: null, perSide: false });
  });
});

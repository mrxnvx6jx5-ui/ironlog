// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDbMock, jsonRequest, readJson, TEST_USER_ID, type DbMock } from "./harness";

/**
 * GET /api/sessions/[id]/suggestions — extras ranked against what the session
 * is for.
 *
 * This is the test the user-scoping suite defers to. That suite proves every
 * read route filters by userId in the query; this route can't, because session
 * ownership is two-branched (Session.userId or Session.program.userId) and
 * PostgREST can't express it as one filter. So it is checked after the fetch by
 * assertSessionOwner, and the refusal has to be proven here instead.
 *
 * The rest covers the contract the logger depends on: the shape of a row, and
 * that the athlete's own preferences reach the ranking.
 */

let currentUserId: string | null = TEST_USER_ID;
let db: DbMock = createDbMock();

vi.mock("@clerk/nextjs/server", () => ({
  auth: () => Promise.resolve({ userId: currentUserId }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => db.client,
}));

const { GET } = await import("@/app/api/sessions/[id]/suggestions/route");

const CONTEXT = { params: Promise.resolve({ id: "session-1" }) };
const call = (url = "https://ironlog.test/api/sessions/session-1/suggestions") =>
  GET(jsonRequest(undefined, { method: "GET", url }), CONTEXT);

/** A chest-focused session: heavy bench, no triceps work. */
const EXERCISES = [
  {
    name: "Barbell Bench Press", role: "core", sets: 4, reps: "5",
    libraryExerciseId: "lib-bench",
    library: { category: "resistance", muscleGroup: "chest", equipment: "barbell" },
  },
];

const LIBRARY = [
  { id: "lib-bench", name: "Barbell Bench Press", category: "resistance", muscleGroup: "chest", equipment: "barbell" },
  { id: "lib-pushdown", name: "Cable Triceps Pushdown", category: "resistance", muscleGroup: "triceps", equipment: "cable" },
  { id: "lib-fly", name: "Dumbbell Chest Fly", category: "resistance", muscleGroup: "chest", equipment: "dumbbell" },
  { id: "lib-calf", name: "Seated Calf Raise", category: "resistance", muscleGroup: "calves", equipment: "machine" },
];

function mock({
  owner = TEST_USER_ID as string | null,
  program = null as { userId: string } | null,
  prefs = null as unknown,
} = {}) {
  return createDbMock({
    Session: { data: { id: "session-1", userId: owner, program } },
    Exercise: { data: EXERCISES },
    LibraryExercise: { data: LIBRARY },
    UserPreferences: { data: prefs },
  });
}

type Body = {
  outcome: { label: string; intensity: string };
  suggestions: Array<{ id: string; name: string; reason: string; sets: number; reps: string; muscleGroup: string }>;
};

beforeEach(() => {
  currentUserId = TEST_USER_ID;
  db = mock();
});

describe("GET /api/sessions/[id]/suggestions", () => {
  it("refuses another athlete's session with a 404, not a 403", async () => {
    db = mock({ owner: "user_someone_else" });
    const res = await call();
    expect(res.status).toBe(404);
    expect(await readJson(res)).toEqual({ error: "Session not found" });
  });

  it("refuses another athlete's program session", async () => {
    db = mock({ owner: null, program: { userId: "user_someone_else" } });
    expect((await call()).status).toBe(404);
  });

  it("never reads the library or the session's exercises for a session it refuses", async () => {
    db = mock({ owner: "user_someone_else" });
    await call();
    expect(db.queriesFor("Exercise")).toHaveLength(0);
    expect(db.queriesFor("LibraryExercise")).toHaveLength(0);
  });

  it("reads the athlete's own preferences and nobody else's", async () => {
    await call();
    expect(db.scopedBy("UserPreferences", "userId", TEST_USER_ID)).toBe(true);
  });

  it("describes what the session is for", async () => {
    const body = (await readJson(await call())) as Body;
    expect(body.outcome.label).toBe("Chest · strength");
    expect(body.outcome.intensity).toBe("strength");
  });

  it("returns extras that serve the session, with a reason and a prescription", async () => {
    const body = (await readJson(await call())) as Body;
    const names = body.suggestions.map((s) => s.name);
    expect(names).toContain("Cable Triceps Pushdown");
    // Already in the session, and unrelated to it, respectively.
    expect(names).not.toContain("Barbell Bench Press");
    expect(names).not.toContain("Seated Calf Raise");

    const pushdown = body.suggestions.find((s) => s.name === "Cable Triceps Pushdown")!;
    expect(pushdown.reason).toMatch(/triceps/);
    expect(pushdown).toMatchObject({ sets: 3, reps: "8" }); // a strength day
  });

  it("drops what the athlete has said they won't do", async () => {
    db = mock({ prefs: { focusMuscleGroups: [], avoidedExercises: "cable triceps pushdown" } });
    const body = (await readJson(await call())) as Body;
    expect(body.suggestions.map((s) => s.name)).not.toContain("Cable Triceps Pushdown");
  });

  it("caps the list, and clamps a silly limit", async () => {
    const body = (await readJson(
      await call("https://ironlog.test/api/sessions/session-1/suggestions?limit=1"),
    )) as Body;
    expect(body.suggestions).toHaveLength(1);
    // A limit of 9999 must not turn into a request for the whole catalogue.
    const big = (await readJson(
      await call("https://ironlog.test/api/sessions/session-1/suggestions?limit=9999"),
    )) as Body;
    expect(big.suggestions.length).toBeLessThanOrEqual(20);
  });

  it("answers with an empty list rather than failing on a session it can't read into", async () => {
    db = createDbMock({
      Session: { data: { id: "session-1", userId: TEST_USER_ID, program: null } },
      Exercise: { data: [] },
      LibraryExercise: { data: [] },
      UserPreferences: { data: null },
    });
    const res = await call();
    expect(res.status).toBe(200);
    expect(((await readJson(res)) as Body).suggestions).toEqual([]);
  });
});

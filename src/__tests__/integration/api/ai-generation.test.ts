// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDbMock, jsonRequest, readJson, TEST_USER_ID } from "./harness";

/**
 * The generation route's handle round trip.
 *
 * The prompt sends short codes ("E42") instead of row UUIDs, and the route
 * resolves them back before anything is validated or stored. That contract
 * spans the prompt text, the model's reply and the database write, so it can't
 * be verified by the unit tests on either end — this drives the whole path with
 * a stubbed model.
 *
 * What matters most: the closed-vocabulary guarantee must not have been
 * weakened. An unknown code has to be rejected exactly like a fabricated UUID
 * was, and nothing that fails validation may reach the program tables.
 */

const LIB = [
  { id: "11111111-1111-4111-8111-111111111111", name: "Back Squat", category: "resistance", muscleGroup: "quads", equipment: "barbell", disciplines: [] },
  { id: "22222222-2222-4222-8222-222222222222", name: "Bench Press", category: "resistance", muscleGroup: "chest", equipment: "barbell", disciplines: [] },
];

let currentUserId: string | null = TEST_USER_ID;
let db = createDbMock();
let modelReply = "";
const createSpy = vi.fn();

vi.mock("@clerk/nextjs/server", () => ({
  auth: () => Promise.resolve({ userId: currentUserId }),
}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => db.client }));
vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    messages = {
      create: (args: unknown) => {
        createSpy(args);
        return Promise.resolve({
          content: [{ type: "text", text: modelReply }],
          usage: { input_tokens: 1, output_tokens: 1 },
        });
      },
    };
  },
}));

const { POST } = await import("@/app/api/ai/route");

/** A minimal well-formed program referencing exercises by whatever id is given. */
function reply(ids: string[]) {
  return JSON.stringify({
    name: "Test Block",
    description: "d",
    blockWeeks: 4,
    progression: "p",
    gaps: [],
    sessions: [
      {
        name: "Day 1",
        sections: [
          {
            name: "Main lift",
            type: "reps",
            trainingType: "weights",
            exercises: ids.map((libraryExerciseId) => ({
              libraryExerciseId, sets: 3, warmupSets: 2, reps: "5",
            })),
          },
        ],
      },
    ],
  });
}

/** A program whose only section is one of the given shape — for the AMRAP rule. */
function replyWithSection(section: Record<string, unknown>) {
  return JSON.stringify({
    name: "Test Block",
    description: "d",
    blockWeeks: 4,
    progression: "p",
    gaps: [],
    sessions: [{ name: "Finisher day", sections: [{ trainingType: "weights", ...section }] }],
  });
}

function seed() {
  return createDbMock({
    LibraryExercise: { data: LIB },
    Program: { data: [] },
    TrainingFeedback: { data: [] },
    WorkoutLog: { data: [] },
    UserPreferences: { data: null },
    GenerationLog: { data: { id: "gen-1" } },
  });
}

// sessionsPerWeek/trainingTypes pinned to match every mocked reply below (one
// session, Weights) — this file's tests are about handle resolution and the
// AMRAP rule, not session-count/type matching, which has its own test file.
const call = () => POST(jsonRequest({ weeks: 4, speed: "quick", sessionsPerWeek: 1, trainingTypes: ["weights"] }), undefined);

/** The JSON the route stored for the accept step to rebuild the program from. */
function storedProgram() {
  const insert = db.queriesFor("GenerationLog")[0]?.ops.find((o) => o.method === "insert");
  const row = insert?.args[0] as { rawResponse?: string; status?: string } | undefined;
  return { status: row?.status, program: row?.rawResponse ? JSON.parse(row.rawResponse) : null };
}

beforeEach(() => {
  currentUserId = TEST_USER_ID;
  db = seed();
  createSpy.mockClear();
});

describe("POST /api/ai — exercise handles", () => {
  it("sends codes, not UUIDs, in the prompt", async () => {
    modelReply = reply(["E1", "E2"]);
    await call();

    const system = (createSpy.mock.calls[0][0] as { system: Array<{ text: string }> }).system[0].text;
    expect(system).toContain("E1 | Back Squat [quads / barbell]");
    expect(system).toContain("E2 | Bench Press [chest / barbell]");
    for (const row of LIB) expect(system).not.toContain(row.id);
  });

  it("resolves the codes back to real library ids before storing", async () => {
    modelReply = reply(["E1", "E2"]);
    const res = await call();
    expect(res.status).toBe(201);

    const { status, program } = storedProgram();
    expect(status).toBe("draft");
    const stored = program.sessions[0].sections[0].exercises;
    expect(stored.map((e: { libraryExerciseId: string }) => e.libraryExerciseId)).toEqual([
      LIB[0].id, LIB[1].id,
    ]);
    // The accept route rebuilds rows from this JSON, so a leftover code there
    // would fail generation later instead of now.
    expect(JSON.stringify(program)).not.toMatch(/"E\d+"/);
  });

  it("copies the authoritative library name onto each exercise", async () => {
    modelReply = reply(["E2"]);
    await call();
    expect(storedProgram().program.sessions[0].sections[0].exercises[0].name).toBe("Bench Press");
  });

  it("rejects a code that isn't in the catalogue, and stores nothing as a draft", async () => {
    modelReply = reply(["E1", "E999"]);
    const res = await call();

    expect(res.status).toBe(422);
    expect(await readJson(res)).toMatchObject({ error: expect.stringContaining("outside the library") });
    expect(storedProgram().status).toBe("rejected");
    // Nothing may reach the program tables on a rejected generation.
    expect(db.queriesFor("Program").some((q) => q.ops.some((o) => o.method === "insert"))).toBe(false);
  });

  it("rejects a fabricated UUID just as it always did", async () => {
    modelReply = reply(["99999999-9999-4999-8999-999999999999"]);
    expect((await call()).status).toBe(422);
    expect(storedProgram().status).toBe("rejected");
  });

  it("accepts the case slips a model actually makes", async () => {
    modelReply = reply(["e1"]);
    const res = await call();
    expect(res.status).toBe(201);
    expect(storedProgram().program.sessions[0].sections[0].exercises[0].libraryExerciseId).toBe(LIB[0].id);
  });

  it("still refuses to generate when the library is empty", async () => {
    db = createDbMock({ LibraryExercise: { data: [] } });
    expect((await call()).status).toBe(409);
  });

  it("requires a signed-in athlete", async () => {
    currentUserId = null;
    const res = await call();
    expect(res.status).toBe(401);
    expect(db.queries).toEqual([]);
  });
});

describe("POST /api/ai — AMRAP is mandatory: more than one exercise, all rep-based", () => {
  it("rejects a single-exercise AMRAP, and stores nothing as a draft", async () => {
    modelReply = replyWithSection({
      name: "Finisher", type: "amrap", timeCapSeconds: 600,
      exercises: [{ libraryExerciseId: "E1", sets: 1, warmupSets: 0, reps: "10" }],
    });
    const res = await call();

    expect(res.status).toBe(422);
    expect(await readJson(res)).toMatchObject({ error: expect.stringContaining("more than one") });
    expect(storedProgram().status).toBe("rejected");
    expect(db.queriesFor("Program").some((q) => q.ops.some((o) => o.method === "insert"))).toBe(false);
  });

  it("rejects an AMRAP exercise carrying an explicit duration", async () => {
    modelReply = replyWithSection({
      name: "Finisher", type: "amrap", timeCapSeconds: 600,
      exercises: [
        { libraryExerciseId: "E1", sets: 1, warmupSets: 0, reps: "1", durationSeconds: 30 },
        { libraryExerciseId: "E2", sets: 1, warmupSets: 0, reps: "10" },
      ],
    });
    const res = await call();

    expect(res.status).toBe(422);
    expect(await readJson(res)).toMatchObject({ error: expect.stringContaining("rep-based") });
    expect(storedProgram().status).toBe("rejected");
  });

  it("rejects a duration the model left sitting in reps text — normalisation runs before this check", async () => {
    // "30s" here is indistinguishable from a rep count until normaliseTimedPrescription
    // reads it — this is the case the AMRAP rule exists to still catch.
    modelReply = replyWithSection({
      name: "Finisher", type: "amrap", timeCapSeconds: 600,
      exercises: [
        { libraryExerciseId: "E1", sets: 1, warmupSets: 0, reps: "30s" },
        { libraryExerciseId: "E2", sets: 1, warmupSets: 0, reps: "10" },
      ],
    });
    const res = await call();
    expect(res.status).toBe(422);
    expect(await readJson(res)).toMatchObject({ error: expect.stringContaining("rep-based") });
  });

  it("accepts an AMRAP circuit of two or more rep-based exercises", async () => {
    modelReply = replyWithSection({
      name: "Finisher", type: "amrap", timeCapSeconds: 600,
      exercises: [
        { libraryExerciseId: "E1", sets: 1, warmupSets: 0, reps: "10" },
        { libraryExerciseId: "E2", sets: 1, warmupSets: 0, reps: "10" },
      ],
    });
    const res = await call();
    expect(res.status).toBe(201);
    expect(storedProgram().status).toBe("draft");
  });

  it("doesn't apply the AMRAP rule to a plain reps section", async () => {
    // A single-exercise "reps" section (e.g. a lone main lift) is normal —
    // the rule is scoped to type "amrap" only.
    modelReply = reply(["E1"]);
    const res = await call();
    expect(res.status).toBe(201);
  });

  it("doesn't apply the AMRAP rule to an interval section", async () => {
    modelReply = replyWithSection({
      name: "Finisher", type: "interval", workSeconds: 40, restBetweenRoundsSeconds: 20, rounds: 8,
      exercises: [{ libraryExerciseId: "E1", sets: 1, warmupSets: 0, reps: "1", durationSeconds: 40 }],
    });
    const res = await call();
    expect(res.status).toBe(201);
  });
});

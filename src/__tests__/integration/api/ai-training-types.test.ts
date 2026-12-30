// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDbMock, jsonRequest, readJson, TEST_USER_ID } from "./harness";

/**
 * docs/program-creation.md Step 2 — sessionsPerWeek/trainingTypes request
 * handling, the per-section "trainingType" field, and the four draft checks
 * (right session count, every chosen type represented, no unchosen type
 * sneaking in, every exercise fitting its own section's type).
 *
 * Library: Back Squat (weights only), Child's Pose (mobility — always kept
 * as a warm-up/cool-down source — and tagged yoga), Easy Jog (cardio only).
 * Sorted alphabetically (the route's own query order), which is also the
 * order handles are assigned in once a test's chosen types filter the list.
 */

const BACK_SQUAT = { id: "11111111-1111-4111-8111-111111111111", name: "Back Squat", category: "resistance", muscleGroup: "quads", equipment: "barbell", disciplines: [] };
const CHILDS_POSE = { id: "22222222-2222-4222-8222-222222222222", name: "Child's Pose", category: "mobility", muscleGroup: "back", equipment: "bodyweight", disciplines: ["yoga"] };
const EASY_JOG = { id: "33333333-3333-4333-8333-333333333333", name: "Easy Jog", category: "cardio", muscleGroup: "full_body", equipment: null, disciplines: [] };
const LIB = [BACK_SQUAT, CHILDS_POSE, EASY_JOG];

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

type Section = { name: string; type?: string; trainingType: string; exercises: Array<{ libraryExerciseId: string; sets?: number; warmupSets?: number; reps?: string }> };

function section(trainingType: string, exercises: string[], over: Partial<Section> = {}): Section {
  return {
    name: over.name ?? "Main",
    type: "reps",
    trainingType,
    exercises: exercises.map((libraryExerciseId) => ({ libraryExerciseId, sets: 3, warmupSets: 0, reps: "5" })),
    ...over,
  };
}

function replyWithSessions(sessions: Array<{ name: string; sections: Section[] }>) {
  return JSON.stringify({ name: "Block", description: "d", blockWeeks: 4, progression: "p", gaps: [], sessions });
}

/** `n` minimal valid weights sessions, each one section referencing `exerciseId`. */
function weightsSessions(n: number, exerciseId: string) {
  return replyWithSessions(
    Array.from({ length: n }, (_, i) => ({ name: `Day ${i + 1}`, sections: [section("weights", [exerciseId])] })),
  );
}

function seed(preferences: Record<string, unknown> | null = null) {
  return createDbMock({
    LibraryExercise: { data: LIB },
    Program: { data: [] },
    TrainingFeedback: { data: [] },
    WorkoutLog: { data: [] },
    UserPreferences: { data: preferences },
    GenerationLog: { data: { id: "gen-1" } },
  });
}

function call(body: Record<string, unknown>) {
  return POST(jsonRequest({ weeks: 4, speed: "quick", ...body }), undefined);
}

function storedStatus() {
  const insert = db.queriesFor("GenerationLog")[0]?.ops.find((o) => o.method === "insert");
  return (insert?.args[0] as { status?: string } | undefined)?.status;
}

function sentPromptContext(): Record<string, unknown> {
  const call0 = createSpy.mock.calls[0]?.[0] as { messages: Array<{ content: string }> };
  const content = call0.messages[0].content;
  return JSON.parse(content.slice(content.indexOf("{")));
}

beforeEach(() => {
  currentUserId = TEST_USER_ID;
  db = seed();
  createSpy.mockClear();
});

describe("POST /api/ai — request validation", () => {
  it("422s on invalid input and never calls the model (no paid call for a bad request)", async () => {
    const res = await call({ sessionsPerWeek: 8 }); // max is 7
    expect(res.status).toBe(422);
    expect(createSpy).not.toHaveBeenCalled();
  });

  it("422s on an unknown training type", async () => {
    const res = await call({ trainingTypes: ["yodel"] });
    expect(res.status).toBe(422);
    expect(createSpy).not.toHaveBeenCalled();
  });

  it("falls back to saved preferences when the request omits the new fields", async () => {
    db = seed({ daysPerWeek: 2, trainingTypes: ["cardio"], equipment: "full_gym", homeEquipment: [], avoidedExerciseIds: [] });
    modelReply = replyWithSessions([
      { name: "Day 1", sections: [section("cardio", [EASY_JOG.id])] },
      { name: "Day 2", sections: [section("cardio", [EASY_JOG.id])] },
    ]);
    const res = await call({});
    expect(res.status).toBe(201);
    expect(sentPromptContext()).toMatchObject({ sessionsPerWeek: 2, trainingTypes: ["cardio"] });
  });

  it("defaults to Weights, 3 sessions, when nothing is requested or saved", async () => {
    modelReply = weightsSessions(3, BACK_SQUAT.id);
    const res = await call({});
    expect(res.status).toBe(201);
    expect(sentPromptContext()).toMatchObject({ sessionsPerWeek: 3, trainingTypes: ["weights"] });
  });

  it("an override beats saved preferences — one session count and type list reach the model, not two", async () => {
    db = seed({ daysPerWeek: 5, trainingTypes: ["weights"], equipment: "full_gym", homeEquipment: [], avoidedExerciseIds: [] });
    modelReply = replyWithSessions([
      { name: "Day 1", sections: [section("yoga", [CHILDS_POSE.id])] },
      { name: "Day 2", sections: [section("yoga", [CHILDS_POSE.id])] },
    ]);
    const res = await call({ sessionsPerWeek: 2, trainingTypes: ["yoga"] });
    expect(res.status).toBe(201);
    const sent = sentPromptContext();
    expect(sent).toMatchObject({ sessionsPerWeek: 2, trainingTypes: ["yoga"] });
    // The saved values must not appear anywhere the model could read them as
    // a second, disagreeing count.
    expect(JSON.stringify(sent)).not.toContain('"daysPerWeek"');
  });
});

describe("POST /api/ai — draft checks", () => {
  it("accepts the correct session count", async () => {
    modelReply = weightsSessions(3, BACK_SQUAT.id);
    const res = await call({ sessionsPerWeek: 3, trainingTypes: ["weights"] });
    expect(res.status).toBe(201);
    expect(storedStatus()).toBe("draft");
  });

  it("rejects too few sessions", async () => {
    modelReply = weightsSessions(2, BACK_SQUAT.id);
    const res = await call({ sessionsPerWeek: 3, trainingTypes: ["weights"] });
    expect(res.status).toBe(422);
    expect(await readJson(res)).toMatchObject({ error: expect.stringContaining("3 sessions were requested") });
    expect(storedStatus()).toBe("rejected");
  });

  it("rejects too many sessions", async () => {
    modelReply = weightsSessions(4, BACK_SQUAT.id);
    const res = await call({ sessionsPerWeek: 3, trainingTypes: ["weights"] });
    expect(res.status).toBe(422);
    expect(await readJson(res)).toMatchObject({ error: expect.stringContaining("3 sessions were requested") });
  });

  it("accepts seven sessions (the upper bound)", async () => {
    modelReply = weightsSessions(7, BACK_SQUAT.id);
    const res = await call({ sessionsPerWeek: 7, trainingTypes: ["weights"] });
    expect(res.status).toBe(201);
  });

  it("rejects a chosen type that never appears in a real (non-warm-up) section", async () => {
    // Yoga was chosen but every section is Weights — a missing type.
    modelReply = weightsSessions(1, BACK_SQUAT.id);
    const res = await call({ sessionsPerWeek: 1, trainingTypes: ["weights", "yoga"] });
    expect(res.status).toBe(422);
    expect(await readJson(res)).toMatchObject({ error: expect.stringContaining('chosen type "yoga" doesn\'t appear') });
    expect(storedStatus()).toBe("rejected");
  });

  it("does not require mobility to have its own section when it's only used as a warm-up/cool-down", async () => {
    // Mobility isn't chosen, and its only appearance is a section literally
    // named "Warm-up" — the documented exception, not a missing type.
    modelReply = replyWithSessions([
      {
        name: "Day 1",
        sections: [section("mobility", [CHILDS_POSE.id], { name: "Warm-up" }), section("weights", [BACK_SQUAT.id])],
      },
    ]);
    const res = await call({ sessionsPerWeek: 1, trainingTypes: ["weights"] });
    expect(res.status).toBe(201);
  });

  it("rejects a section using a type that wasn't chosen (and isn't a mobility warm-up/cool-down)", async () => {
    modelReply = replyWithSessions([
      {
        name: "Day 1",
        sections: [
          section("weights", [BACK_SQUAT.id]),
          section("mobility", [CHILDS_POSE.id], { name: "Random extra" }), // not chosen, not named as a warm-up
        ],
      },
    ]);
    const res = await call({ sessionsPerWeek: 1, trainingTypes: ["weights"] });
    expect(res.status).toBe(422);
    expect(await readJson(res)).toMatchObject({ error: expect.stringContaining('uses "mobility", which wasn\'t one of the chosen types') });
  });

  it("rejects an exercise that doesn't fit its section's declared type", async () => {
    // Child's Pose (mobility) sitting in a section declared "weights".
    modelReply = replyWithSessions([{ name: "Day 1", sections: [section("weights", [CHILDS_POSE.id])] }]);
    const res = await call({ sessionsPerWeek: 1, trainingTypes: ["weights"] });
    expect(res.status).toBe(422);
    expect(await readJson(res)).toMatchObject({ error: expect.stringContaining("doesn't qualify for its section's type \"weights\"") });
    expect(storedStatus()).toBe("rejected");
  });

  it("accepts a Yoga-only block using a yoga-qualifying exercise", async () => {
    modelReply = replyWithSessions([
      { name: "Day 1", sections: [section("yoga", [CHILDS_POSE.id], { name: "Yoga flow" })] },
    ]);
    const res = await call({ sessionsPerWeek: 1, trainingTypes: ["yoga"] });
    expect(res.status).toBe(201);
    expect(storedStatus()).toBe("draft");
  });

  it("accepts one combined session covering three chosen types at once", async () => {
    modelReply = replyWithSessions([
      {
        name: "Day 1",
        sections: [
          section("weights", [BACK_SQUAT.id]),
          section("yoga", [CHILDS_POSE.id], { name: "Yoga flow" }),
          section("cardio", [EASY_JOG.id], { name: "Cardio finish" }),
        ],
      },
    ]);
    const res = await call({ sessionsPerWeek: 1, trainingTypes: ["weights", "yoga", "cardio"] });
    expect(res.status).toBe(201);
    expect(storedStatus()).toBe("draft");
  });
});

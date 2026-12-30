// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDbMock, jsonRequest, readJson } from "./harness";

/**
 * docs/admin-ui.md Step 1: the admin library API — status/types/source/
 * previous name/cues/artwork on read, tags/cues/source on write, and the two
 * hard rejections (archived exercises, exercise names) that protect history
 * grouping and the "none" status from ever being edited by mistake.
 */

type AdminStatus = { user: { id: string; email: string | null } | null; isAllowlisted: boolean };
let adminStatus: AdminStatus = { user: { id: "admin-1", email: "admin@example.com" }, isAllowlisted: true };
let db = createDbMock();

vi.mock("@/lib/admin/auth", () => ({ getAdminStatus: () => Promise.resolve(adminStatus) }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => db.client }));

const { GET, POST, PATCH } = await import("@/app/api/admin/library/route");
const { GET: GET_BY_ID } = await import("@/app/api/admin/library/[id]/route");

const AVAILABLE_ROW = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Back Squat",
  category: "resistance",
  muscleGroup: "quads",
  equipment: "barbell",
  instructions: "Bar on back, squat down, stand up.",
  videoUrl: null,
  isActive: true,
  isArchived: false,
  source: "github",
  legacyName: null,
  disciplines: [],
  createdAt: "2026-01-01T00:00:00.000Z",
  content: { cues: ["Brace", "Knees out"], commonMistake: "Rounding the back" },
  animation: { id: "anim-1" },
};

const ARCHIVED_ROW = {
  ...AVAILABLE_ROW,
  id: "22222222-2222-4222-8222-222222222222",
  name: "Old Bench Press",
  isActive: false,
  isArchived: true,
  legacyName: "Barbell Bench Press",
  content: null,
  animation: null,
};

const YOGA_ROW = {
  ...AVAILABLE_ROW,
  id: "33333333-3333-4333-8333-333333333333",
  name: "Child's Pose",
  category: "mobility",
  equipment: null,
  disciplines: ["yoga"],
  content: null,
  animation: null,
};

beforeEach(() => {
  adminStatus = { user: { id: "admin-1", email: "admin@example.com" }, isAllowlisted: true };
  db = createDbMock();
});

describe("GET /api/admin/library", () => {
  it("derives status, types, source, previous name, cues and artwork", async () => {
    db = createDbMock({ LibraryExercise: { data: [AVAILABLE_ROW, ARCHIVED_ROW, YOGA_ROW] } });
    const res = await GET(jsonRequest(undefined, { method: "GET" }), undefined);
    expect(res.status).toBe(200);
    const { exercises } = (await readJson(res)) as { exercises: Array<Record<string, unknown>> };

    const available = exercises.find((e) => e.id === AVAILABLE_ROW.id)!;
    expect(available).toMatchObject({
      status: "available",
      types: ["weights"],
      source: "github",
      previousName: null,
      cues: ["Brace", "Knees out"],
      commonMistake: "Rounding the back",
      hasArtwork: true,
    });

    const archived = exercises.find((e) => e.id === ARCHIVED_ROW.id)!;
    expect(archived).toMatchObject({
      status: "archived",
      previousName: "Barbell Bench Press",
      cues: null,
      hasArtwork: false,
    });

    const yoga = exercises.find((e) => e.id === YOGA_ROW.id)!;
    expect(yoga.types).toEqual(["yoga", "mobility"]);
  });

  it("surfaces a database failure as a real error, not an empty list", async () => {
    db = createDbMock({ LibraryExercise: { error: { message: "connection reset" } } });
    const res = await GET(jsonRequest(undefined, { method: "GET" }), undefined);
    expect(res.status).toBe(500);
  });
});

describe("POST /api/admin/library", () => {
  const valid = { name: "Incline Cable Fly", category: "resistance", muscleGroup: "chest", instructions: "Press." };

  it("always records a hand-added exercise as custom, never blank", async () => {
    // The precheck ("any exercise already using this name?") and the insert
    // both query LibraryExercise; `data: null` is what makes the precheck
    // find nothing, and the mock gives that same `data` back for the insert
    // too — only the recorded insert *arguments* are asserted on below, not
    // the row this stub hands back for it.
    db = createDbMock({ LibraryExercise: { data: null } });
    const res = await POST(jsonRequest(valid), undefined);
    expect(res.status).toBe(201);
    const insert = db.queriesFor("LibraryExercise").find((q) => q.ops.some((o) => o.method === "insert"));
    const args = insert?.ops.find((o) => o.method === "insert")?.args[0] as Record<string, unknown>;
    expect(args.source).toBe("custom");
  });

  it("accepts yoga/Pilates tags at creation", async () => {
    db = createDbMock({ LibraryExercise: { data: null } });
    await POST(jsonRequest({ ...valid, disciplines: ["yoga"] }), undefined);
    const insert = db.queriesFor("LibraryExercise").find((q) => q.ops.some((o) => o.method === "insert"));
    const args = insert?.ops.find((o) => o.method === "insert")?.args[0] as Record<string, unknown>;
    expect(args.disciplines).toEqual(["yoga"]);
  });

  it("rejects a duplicate name and says which status it matches, before ever inserting", async () => {
    db = createDbMock({ LibraryExercise: { data: { isActive: false, isArchived: true } } });
    const res = await POST(jsonRequest(valid), undefined);
    expect(res.status).toBe(409);
    expect(await readJson(res)).toMatchObject({ error: expect.stringContaining("archived") });
    expect(db.queriesFor("LibraryExercise").some((q) => q.ops.some((o) => o.method === "insert"))).toBe(false);
  });
});

describe("PATCH /api/admin/library", () => {
  it("rejects any change to an archived exercise", async () => {
    db = createDbMock({ LibraryExercise: { data: ARCHIVED_ROW } });
    const res = await PATCH(jsonRequest({ id: ARCHIVED_ROW.id, isActive: true }, { method: "PATCH" }), undefined);
    expect(res.status).toBe(422);
    expect(await readJson(res)).toMatchObject({ error: expect.stringContaining("read-only") });
    expect(db.queriesFor("LibraryExercise").some((q) => q.ops.some((o) => o.method === "update"))).toBe(false);
  });

  it("rejects a name change without ever touching the database", async () => {
    const res = await PATCH(jsonRequest({ id: AVAILABLE_ROW.id, name: "New Name" }, { method: "PATCH" }), undefined);
    expect(res.status).toBe(422);
    expect(await readJson(res)).toMatchObject({ error: expect.stringContaining("can't be changed") });
    expect(db.queries).toEqual([]);
  });

  it("writes tags, cues and source, and returns the refreshed row", async () => {
    db = createDbMock({
      LibraryExercise: { data: AVAILABLE_ROW },
      ExerciseContent: { data: { exerciseId: AVAILABLE_ROW.id } },
    });
    const res = await PATCH(
      jsonRequest(
        { id: AVAILABLE_ROW.id, disciplines: ["pilates"], cues: ["New cue"], commonMistake: "New mistake", source: "custom" },
        { method: "PATCH" },
      ),
      undefined,
    );
    expect(res.status).toBe(200);

    const update = db.queriesFor("LibraryExercise").find((q) => q.ops.some((o) => o.method === "update"));
    const updateArgs = update?.ops.find((o) => o.method === "update")?.args[0] as Record<string, unknown>;
    expect(updateArgs).toMatchObject({ disciplines: ["pilates"], source: "custom" });

    const upsert = db.queriesFor("ExerciseContent").find((q) => q.ops.some((o) => o.method === "upsert"));
    const upsertArgs = upsert?.ops.find((o) => o.method === "upsert")?.args[0] as Record<string, unknown>;
    expect(upsertArgs).toMatchObject({ exerciseId: AVAILABLE_ROW.id, cues: ["New cue"], commonMistake: "New mistake" });
  });

  it("rejects an empty patch", async () => {
    db = createDbMock({ LibraryExercise: { data: AVAILABLE_ROW } });
    const res = await PATCH(jsonRequest({ id: AVAILABLE_ROW.id }, { method: "PATCH" }), undefined);
    expect(res.status).toBe(422);
  });

  it("404s for an id that doesn't exist", async () => {
    db = createDbMock({ LibraryExercise: { data: null } });
    const res = await PATCH(jsonRequest({ id: AVAILABLE_ROW.id, isActive: false }, { method: "PATCH" }), undefined);
    expect(res.status).toBe(404);
  });
});

describe("GET /api/admin/library/[id]", () => {
  const call = (id: string) =>
    GET_BY_ID(jsonRequest(undefined, { method: "GET" }), { params: Promise.resolve({ id }) });

  it("returns the same shaped exercise the list uses, for the edit screen", async () => {
    db = createDbMock({ LibraryExercise: { data: ARCHIVED_ROW } });
    const res = await call(ARCHIVED_ROW.id);
    expect(res.status).toBe(200);
    expect(await readJson(res)).toMatchObject({ status: "archived", previousName: "Barbell Bench Press" });
  });

  it("404s for an id that doesn't exist", async () => {
    db = createDbMock({ LibraryExercise: { data: null } });
    const res = await call("00000000-0000-4000-8000-000000000000");
    expect(res.status).toBe(404);
  });
});

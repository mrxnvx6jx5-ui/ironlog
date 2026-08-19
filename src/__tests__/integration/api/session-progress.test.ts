// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDbMock, jsonRequest, readJson, TEST_USER_ID } from "./harness";
import { PROGRESS_VERSION } from "@/lib/workout/progress";

/**
 * The workout checkpoint route.
 *
 * Two properties are worth a test rather than an assumption. First, the draft
 * holds a session's worth of unsubmitted training, so it has to be scoped to
 * the athlete on the way in AND on the way out — the service-role client
 * bypasses RLS, so nothing else is stopping a cross-athlete read. Second, the
 * draft is athlete-supplied JSON going into a JSONB column that is rewritten
 * repeatedly, so a junk or oversized body must be refused rather than stored.
 */

let currentUserId: string | null = TEST_USER_ID;
let db = createDbMock();

vi.mock("@clerk/nextjs/server", () => ({
  auth: () => Promise.resolve({ userId: currentUserId }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => db.client,
}));

const { GET, PUT, POST, DELETE } = await import("@/app/api/sessions/[id]/progress/route");

const SESSION_ID = "session-1";
const EX = "11111111-1111-4111-8111-111111111111";
const CONTEXT = { params: Promise.resolve({ id: SESSION_ID }) };

const ownedSession = { id: SESSION_ID, userId: TEST_USER_ID, programId: null, program: null };

const snapshot = (over: Record<string, unknown> = {}) => ({
  version: PROGRESS_VERSION,
  sets: { [EX]: [{ reps: "8", load: "60", done: true, warmup: false }] },
  roundsBySection: {},
  roundEx: {},
  sectionDone: {},
  addedIds: [],
  supersetGroups: {},
  ...over,
});

const put = (body: unknown) => PUT(jsonRequest(body, { method: "PUT" }), CONTEXT);
const get = () => GET(jsonRequest(undefined, { method: "GET" }), CONTEXT);
const del = () => DELETE(jsonRequest(undefined, { method: "DELETE" }), CONTEXT);

beforeEach(() => {
  currentUserId = TEST_USER_ID;
  db = createDbMock({ Session: { data: ownedSession } });
});

describe("PUT /api/sessions/[id]/progress", () => {
  it("upserts the draft on (userId, sessionId) so checkpoints overwrite instead of piling up", async () => {
    const res = await put({ state: snapshot(), durationSeconds: 900 });
    expect(res.status).toBe(200);

    const [write] = db.queriesFor("SessionProgress");
    const upsert = write.ops.find((op) => op.method === "upsert");
    expect(upsert).toBeDefined();
    expect(upsert?.args[0]).toMatchObject({
      userId: TEST_USER_ID,
      sessionId: SESSION_ID,
      durationSeconds: 900,
    });
    expect(upsert?.args[1]).toEqual({ onConflict: "userId,sessionId" });
  });

  it("refuses a draft for another athlete's session", async () => {
    db = createDbMock({ Session: { data: { ...ownedSession, userId: "user_someone_else" } } });
    const res = await put({ state: snapshot(), durationSeconds: 10 });
    expect(res.status).toBe(404);
    expect(db.queriesFor("SessionProgress")).toHaveLength(0);
  });

  it("rejects a snapshot from a version it doesn't understand", async () => {
    const res = await put({ state: { ...snapshot(), version: PROGRESS_VERSION + 1 }, durationSeconds: 0 });
    expect(res.status).toBe(422);
    expect(db.queriesFor("SessionProgress")).toHaveLength(0);
  });

  it("rejects a malformed snapshot rather than storing junk in the JSONB column", async () => {
    expect((await put({ state: { version: PROGRESS_VERSION }, durationSeconds: 0 })).status).toBe(422);
    expect((await put({ durationSeconds: 0 })).status).toBe(422);
    expect((await put("not json at all")).status).toBe(422);
  });

  it("caps the snapshot so a draft can't be used to fill the table", async () => {
    const huge = Array.from({ length: 200 }, () => ({ reps: "8", load: "60", done: true, warmup: false }));
    const res = await put({ state: snapshot({ sets: { [EX]: huge } }), durationSeconds: 0 });
    expect(res.status).toBe(422);
  });

  it("rejects an implausible session clock", async () => {
    expect((await put({ state: snapshot(), durationSeconds: -1 })).status).toBe(422);
    expect((await put({ state: snapshot(), durationSeconds: 999999 })).status).toBe(422);
  });

  it("accepts a checkpoint containing travel-mode stand-ins", async () => {
    // Regression: set keys were validated as bare uuids, but a stand-in is
    // keyed `swap:<the id it replaces>` because it has no row until submit.
    // Every checkpoint 422'd the moment travel mode was used, and the athlete
    // saw only "NOT SAVED".
    const standIn = {
      id: `swap:${EX}`,
      name: "Back Dumbbell Squat",
      libraryExerciseId: "22222222-2222-4222-8222-222222222222",
      role: "core",
      sectionId: null,
      order: 0,
      sets: 5,
      warmupSets: 3,
      reps: "5",
      loadTarget: null,
      restSeconds: 180,
      supersetGroup: null,
      library: { instructions: null, videoUrl: null, category: "resistance", equipment: "dumbbell", muscleGroup: "quads" },
    };
    const res = await put({
      state: snapshot({
        sets: { [`swap:${EX}`]: [{ reps: "5", load: "40", done: true, warmup: false }] },
        swaps: { [EX]: standIn },
      }),
      durationSeconds: 300,
    });
    expect(res.status).toBe(200);
    const upsert = db.queriesFor("SessionProgress")[0].ops.find((op) => op.method === "upsert");
    expect((upsert?.args[0] as { state: { swaps: unknown } }).state.swaps).toMatchObject({ [EX]: { name: "Back Dumbbell Squat" } });
  });

  it("still rejects a set key that is neither an exercise id nor a stand-in", async () => {
    const res = await put({
      state: snapshot({ sets: { "'; drop table": [{ reps: "5", load: "40", done: true, warmup: false }] } }),
      durationSeconds: 0,
    });
    expect(res.status).toBe(422);
  });

  it("accepts the same payload over POST, which is all sendBeacon can send", async () => {
    const res = await POST(jsonRequest({ state: snapshot(), durationSeconds: 60 }, { method: "POST" }), CONTEXT);
    expect(res.status).toBe(200);
    expect(db.queriesFor("SessionProgress")).toHaveLength(1);
  });
});

describe("GET /api/sessions/[id]/progress", () => {
  it("scopes the read to the signed-in athlete", async () => {
    db = createDbMock({
      Session: { data: ownedSession },
      SessionProgress: { data: { state: snapshot(), durationSeconds: 120, updatedAt: "2026-08-20T00:00:00Z" } },
    });
    const res = await get();
    expect(res.status).toBe(200);
    expect(await readJson(res)).toMatchObject({ progress: { durationSeconds: 120 } });
    expect(db.scopedBy("SessionProgress", "userId", TEST_USER_ID)).toBe(true);
    expect(db.scopedBy("SessionProgress", "sessionId", SESSION_ID)).toBe(true);
  });

  it("answers null when there's nothing to resume", async () => {
    db = createDbMock({ Session: { data: ownedSession }, SessionProgress: { data: null } });
    expect(await readJson(await get())).toEqual({ progress: null });
  });

  it("won't hand back a draft written by an older logger", async () => {
    db = createDbMock({
      Session: { data: ownedSession },
      SessionProgress: {
        data: { state: { ...snapshot(), version: PROGRESS_VERSION - 1 }, durationSeconds: 5, updatedAt: "x" },
      },
    });
    expect(await readJson(await get())).toEqual({ progress: null });
  });

  it("refuses another athlete's session", async () => {
    db = createDbMock({ Session: { data: { ...ownedSession, userId: "user_someone_else" } } });
    expect((await get()).status).toBe(404);
    expect(db.queriesFor("SessionProgress")).toHaveLength(0);
  });
});

describe("DELETE /api/sessions/[id]/progress", () => {
  it("deletes only this athlete's draft for this session", async () => {
    const res = await del();
    expect(res.status).toBe(200);
    expect(db.scopedBy("SessionProgress", "userId", TEST_USER_ID)).toBe(true);
    expect(db.scopedBy("SessionProgress", "sessionId", SESSION_ID)).toBe(true);
  });

  it("refuses another athlete's session", async () => {
    db = createDbMock({ Session: { data: { ...ownedSession, userId: "user_someone_else" } } });
    expect((await del()).status).toBe(404);
    expect(db.queriesFor("SessionProgress")).toHaveLength(0);
  });
});

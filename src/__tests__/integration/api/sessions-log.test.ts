// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDbMock, jsonRequest, readJson, TEST_USER_ID } from "./harness";

/**
 * POST /api/sessions/log used to insert a WorkoutLog (and its SetLogs) for
 * whatever `sessionId` the client sent, with no ownership check at all — the
 * service-role client bypasses RLS, so any signed-in athlete could log
 * against any session id, owned by them or not. This covers the fix
 * (assertSessionOwner, same as every other write-to-a-session route), and
 * the one case it's deliberately widened for: Malvern FC's shared session.
 */

let currentUserId: string | null = TEST_USER_ID;
let db = createDbMock();

vi.mock("@clerk/nextjs/server", () => ({
  auth: () => Promise.resolve({ userId: currentUserId }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => db.client,
}));

const { POST } = await import("@/app/api/sessions/log/route");

const SESSION_ID = "00000000-0000-4000-8000-000000000001";
const EXERCISE_ID = "00000000-0000-4000-8000-000000000002";

const BODY = {
  sessionId: SESSION_ID,
  sets: [{ exerciseId: EXERCISE_ID, setNumber: 1, reps: 5, load: 100 }],
};

function session(over: Record<string, unknown>) {
  return { id: SESSION_ID, userId: null, program: null, ...over };
}

beforeEach(() => {
  currentUserId = TEST_USER_ID;
});

describe("POST /api/sessions/log", () => {
  it("logs against a session the caller owns directly (freestyle)", async () => {
    db = createDbMock({
      Session: { data: session({ userId: TEST_USER_ID }) },
      WorkoutLog: { data: { id: "wl1", sessionId: SESSION_ID, userId: TEST_USER_ID } },
    });
    const res = await POST(jsonRequest(BODY), undefined);
    expect(res.status).toBe(201);
    expect(db.queriesFor("SetLog")).toHaveLength(1);
  });

  it("logs against a program session the caller owns", async () => {
    db = createDbMock({
      Session: { data: session({ programId: "p1", program: { userId: TEST_USER_ID, isShared: false } }) },
      WorkoutLog: { data: { id: "wl1" } },
    });
    expect((await POST(jsonRequest(BODY), undefined)).status).toBe(201);
  });

  it("refuses a session owned by another athlete", async () => {
    db = createDbMock({
      Session: { data: session({ userId: "user_someone_else" }) },
    });
    const res = await POST(jsonRequest(BODY), undefined);
    expect(res.status).toBe(404);
    expect(await readJson(res)).toEqual({ error: "Session not found" });
    // The whole point: nothing got written.
    expect(db.queriesFor("WorkoutLog")).toHaveLength(0);
  });

  it("refuses a session that doesn't exist", async () => {
    db = createDbMock({ Session: { data: null } });
    expect((await POST(jsonRequest(BODY), undefined)).status).toBe(404);
  });

  it("lets ANY signed-in athlete log against Malvern FC's shared session", async () => {
    db = createDbMock({
      Session: {
        data: session({ programId: "malvern-program", program: { userId: "user_hamish", isShared: true } }),
      },
      WorkoutLog: { data: { id: "wl1" } },
    });
    currentUserId = "user_someone_else";
    const res = await POST(jsonRequest(BODY), undefined);
    expect(res.status).toBe(201);
  });

  it("still requires a signed-in athlete", async () => {
    currentUserId = null;
    db = createDbMock({ Session: { data: session({ userId: TEST_USER_ID }) } });
    const res = await POST(jsonRequest(BODY), undefined);
    expect(res.status).toBe(401);
    expect(db.queries).toEqual([]);
  });
});

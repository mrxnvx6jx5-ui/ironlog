// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDbMock, jsonRequest, readJson, TEST_USER_ID } from "./harness";

/**
 * Regression test for an IDOR found by the scoping suite.
 *
 * GET /api/sessions/[id] fetched by id alone and never checked ownership — it
 * didn't even read `userId` off the auth result. Because the service-role
 * client bypasses RLS, any signed-in athlete could read any session, and every
 * exercise in it, given its id.
 *
 * Ownership has two branches and both need covering: freestyle sessions are
 * owned via Session.userId, program sessions via Session.programId ->
 * Program.userId.
 */

let currentUserId: string | null = TEST_USER_ID;
let db = createDbMock();

vi.mock("@clerk/nextjs/server", () => ({
  auth: () => Promise.resolve({ userId: currentUserId }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => db.client,
}));

const { GET } = await import("@/app/api/sessions/[id]/route");

const CONTEXT = { params: Promise.resolve({ id: "session-1" }) };
const call = () => GET(jsonRequest(undefined, { method: "GET" }), CONTEXT);

function session(over: Record<string, unknown>) {
  return {
    id: "session-1",
    name: "Day 1",
    userId: null,
    programId: null,
    program: null,
    sections: [],
    exercises: [{ id: "e1", name: "Back Squat", ephemeral: false }],
    ...over,
  };
}

beforeEach(() => {
  currentUserId = TEST_USER_ID;
});

describe("GET /api/sessions/[id]", () => {
  it("returns a freestyle session owned directly by the athlete", async () => {
    db = createDbMock({ Session: { data: session({ userId: TEST_USER_ID }) } });
    const res = await call();
    expect(res.status).toBe(200);
    expect(await readJson(res)).toMatchObject({ id: "session-1", name: "Day 1" });
  });

  it("returns a program session owned through its program", async () => {
    db = createDbMock({
      Session: { data: session({ programId: "p1", program: { userId: TEST_USER_ID } }) },
    });
    expect((await call()).status).toBe(200);
  });

  it("refuses another athlete's freestyle session", async () => {
    db = createDbMock({ Session: { data: session({ userId: "user_someone_else" }) } });
    const res = await call();
    expect(res.status).toBe(404);
    expect(await readJson(res)).toEqual({ error: "Session not found" });
  });

  it("refuses another athlete's program session", async () => {
    db = createDbMock({
      Session: { data: session({ programId: "p1", program: { userId: "user_someone_else" } }) },
    });
    expect((await call()).status).toBe(404);
  });

  it("answers 404, not 403, so a wrong-owner request can't confirm the id exists", async () => {
    db = createDbMock({ Session: { data: session({ userId: "user_someone_else" }) } });
    const denied = await call();
    db = createDbMock({ Session: { data: null, error: { message: "no rows" } } });
    const missing = await call();
    // Indistinguishable to the caller.
    expect(denied.status).toBe(missing.status);
    expect(await readJson(denied)).toEqual(await readJson(missing));
  });

  it("does not leak the ownership join in the response", async () => {
    db = createDbMock({
      Session: { data: session({ programId: "p1", program: { userId: TEST_USER_ID } }) },
    });
    expect(await readJson(await call())).not.toHaveProperty("program");
  });

  it("drops mid-workout ephemeral exercises from the template", async () => {
    db = createDbMock({
      Session: {
        data: session({
          userId: TEST_USER_ID,
          exercises: [
            { id: "e1", name: "Back Squat", ephemeral: false },
            { id: "e2", name: "Added mid-set", ephemeral: true },
          ],
        }),
      },
    });
    const body = (await readJson(await call())) as { exercises: Array<{ id: string }> };
    expect(body.exercises.map((e) => e.id)).toEqual(["e1"]);
  });

  it("lets any signed-in athlete read a shared session that isn't theirs", async () => {
    db = createDbMock({
      Session: {
        data: session({ programId: "malvern-program", program: { userId: "user_someone_else", isShared: true } }),
      },
    });
    const res = await call();
    expect(res.status).toBe(200);
    expect(await readJson(res)).toMatchObject({ id: "session-1" });
  });

  it("still refuses a non-shared program that isn't theirs", async () => {
    db = createDbMock({
      Session: {
        data: session({ programId: "p1", program: { userId: "user_someone_else", isShared: false } }),
      },
    });
    expect((await call()).status).toBe(404);
  });

  it("still requires a signed-in athlete", async () => {
    currentUserId = null;
    db = createDbMock({ Session: { data: session({ userId: TEST_USER_ID }) } });
    expect((await call()).status).toBe(401);
    expect(db.queries).toEqual([]);
  });
});

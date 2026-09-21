// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDbMock, TEST_USER_ID, type DbMock } from "./harness";

/**
 * GET /api/programs/[id]/summary.
 *
 * The route's actual arithmetic — totals, new PBs, week labels — is unit
 * tested against lib/programs/program-summary directly, without a database.
 * What belongs here is what only shows up wired to a real request: that a
 * program in any lifecycle state answers rather than 404s (completing or
 * archiving a program deletes its ScheduledSession rows, which is exactly the
 * case this route exists to survive), that every read is scoped to the
 * signed-in athlete, and that the reads which don't depend on each other are
 * actually issued together rather than one after another.
 */

let currentUserId: string | null = TEST_USER_ID;
let db: DbMock = createDbMock();

vi.mock("@clerk/nextjs/server", () => ({
  auth: () => Promise.resolve({ userId: currentUserId }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => db.client,
}));

const { GET } = await import("@/app/api/programs/[id]/summary/route");

const CONTEXT = { params: Promise.resolve({ id: "prog-1" }) };
const call = () => GET(new Request("https://ironlog.test/api/programs/prog-1/summary"), CONTEXT);

function program(over: Record<string, unknown> = {}) {
  return {
    id: "prog-1",
    name: "Hypertrophy Block",
    description: null,
    goal: "Build muscle",
    isActive: true,
    isArchived: false,
    completedAt: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    weekFocus: null,
    sessions: [{ id: "sess-1", name: "Lower A" }, { id: "sess-2", name: "Upper A" }],
    ...over,
  };
}

function deferred(): { promise: Promise<void>; release: () => void } {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => { release = resolve; });
  return { promise, release };
}
const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

beforeEach(() => {
  currentUserId = TEST_USER_ID;
  db = createDbMock({
    Program: { data: program() },
    ScheduledSession: { data: [] },
    WorkoutLog: { data: [] },
  });
});

describe("in every lifecycle state", () => {
  it("answers for an active program", async () => {
    const res = await call();
    expect(res.status).toBe(200);
    expect((await res.json()).status).toBe("active");
  });

  it("answers for a completed program — whose schedule has already been deleted", async () => {
    db = createDbMock({
      Program: { data: program({ isActive: false, completedAt: "2026-03-01T00:00:00.000Z" }) },
      ScheduledSession: { data: [] },
      WorkoutLog: { data: [] },
    });
    const res = await call();
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.status).toBe("completed");
    // No schedule left to measure "what's left" against — the totals still
    // answer, but there is no block progress to report.
    expect(body.block).toBeNull();
  });

  it("answers for an archived program", async () => {
    db = createDbMock({
      Program: { data: program({ isActive: false, isArchived: true }) },
      ScheduledSession: { data: [] },
      WorkoutLog: { data: [] },
    });
    const res = await call();
    expect((await res.json()).status).toBe("archived");
  });

  it("answers for a program that was created but never activated", async () => {
    db = createDbMock({
      Program: { data: program({ isActive: false }) },
      ScheduledSession: { data: [] },
      WorkoutLog: { data: [] },
    });
    const res = await call();
    expect((await res.json()).status).toBe("inactive");
  });

  it("degrades to an empty summary for a program with no sessions yet", async () => {
    db = createDbMock({ Program: { data: program({ sessions: [] }) } });
    const res = await call();
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.totals.sessionsTrained).toBe(0);
    expect(body.block).toBeNull();
    // Nothing to look up once there are no sessions — no query should have
    // been issued beyond the program itself.
    expect(db.queries.map((q) => q.table)).toEqual(["Program"]);
  });
});

describe("ownership", () => {
  it("404s for a program that doesn't exist or isn't this athlete's", async () => {
    db = createDbMock({ Program: { data: null } });
    const res = await call();
    expect(res.status).toBe(404);
  });

  it("scopes the program lookup and every subsequent read to the signed-in athlete", async () => {
    await call();
    expect(db.scopedBy("Program", "userId", TEST_USER_ID)).toBe(true);
    expect(db.scopedBy("ScheduledSession", "userId", TEST_USER_ID)).toBe(true);
    expect(db.scopedBy("WorkoutLog", "userId", TEST_USER_ID)).toBe(true);
  });

  it("refuses a signed-out request", async () => {
    currentUserId = null;
    const res = await call();
    expect(res.status).toBe(401);
  });
});

describe("round trips", () => {
  it("costs one query, then a second query, then three run together", async () => {
    const gate = deferred();
    db = createDbMock(
      { Program: { data: program() }, ScheduledSession: { data: [] }, WorkoutLog: { data: [] } },
      { gate: gate.promise },
    );

    const pending = call();
    await settle();
    // The program lookup has to resolve before the route knows which
    // sessions to ask about, so only it is open at this point.
    expect(db.queries.map((q) => q.table)).toEqual(["Program"]);

    gate.release();
    await settle();
    // Once it has the session ids, the three independent reads — what's
    // still scheduled, what was trained, and the athlete's prior history —
    // are issued together rather than one after another.
    expect(db.queries.map((q) => q.table)).toEqual([
      "Program", "ScheduledSession", "WorkoutLog", "WorkoutLog",
    ]);

    expect((await pending).status).toBe(200);
  });
});

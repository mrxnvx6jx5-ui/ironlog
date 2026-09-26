// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDbMock, TEST_USER_ID, type DbMock } from "./harness";

/**
 * What a screen costs, in database round trips.
 *
 * The app's functions run in Sydney and the database is in Singapore, so every
 * query is roughly 90ms of waiting no matter how trivial it is. That makes the
 * number of round trips a route makes — and whether independent ones overlap —
 * the thing that decides how fast a screen feels, far more than any query's own
 * cost. The calendar was slow because it spent 800ms on transport for reads
 * that took 30ms to execute.
 *
 * None of that is visible to the type checker: `await a; await b` and
 * `Promise.all([a, b])` have identical types and identical results, and differ
 * only in how long the athlete waits. So it is asserted here instead.
 *
 * These are budgets, not targets. Raising one is a normal thing to do when a
 * route genuinely needs more data — but it should be a decision someone makes
 * on purpose, with the cost written down, rather than something that drifts in
 * one `await` at a time.
 *
 * Deliberately not timed. A wall-clock assertion in CI measures the runner's
 * mood, and would pass happily while a route quietly doubled its round trips.
 */

let currentUserId: string | null = TEST_USER_ID;
let db: DbMock = createDbMock();

vi.mock("@clerk/nextjs/server", () => ({
  auth: () => Promise.resolve({ userId: currentUserId }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => db.client,
}));

const schedule = await import("@/app/api/schedule/route");
const programs = await import("@/app/api/programs/route");
const history = await import("@/app/api/history/route");
const library = await import("@/app/api/library/route");
const lastSets = await import("@/app/api/sessions/[id]/last-sets/route");
const programSummary = await import("@/app/api/programs/[id]/summary/route");
const programProgression = await import("@/app/api/programs/[id]/progression/route");

/** A promise a test opens and closes by hand. */
function deferred(): { promise: Promise<void>; release: () => void } {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => { release = resolve; });
  return { promise, release };
}

/** Let every already-queued microtask run, without resolving the gate. */
const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

const request = (path = "/api/route") => new Request(`https://ironlog.test${path}`);

beforeEach(() => {
  currentUserId = TEST_USER_ID;
  db = createDbMock();
});

describe("round trips per route", () => {
  // The budget each of these routes is expected to stay inside. A route that
  // needs to look something up before it knows what to ask for next will cost
  // more than one; the ones here don't.
  const routes: Array<{ name: string; budget: number; run: () => Promise<Response> }> = [
    { name: "GET /api/schedule", budget: 2, run: () => schedule.GET(request("/api/schedule"), undefined) },
    { name: "GET /api/programs", budget: 1, run: () => programs.GET(request("/api/programs"), undefined) },
    { name: "GET /api/history", budget: 1, run: () => history.GET(request("/api/history"), undefined) },
    { name: "GET /api/library", budget: 1, run: () => library.GET(request("/api/library"), undefined) },
    {
      name: "GET /api/sessions/[id]/last-sets",
      budget: 1,
      run: () => lastSets.GET(request("/api/sessions/s1/last-sets"), { params: Promise.resolve({ id: "s1" }) }),
    },
    {
      // A detail page, not a hot list — 4 rather than 1 is the decision this
      // budget exists to make explicit. It costs two round trips, not four:
      // the program lookup, then three independent reads (what's still
      // scheduled, what was trained, prior history for the PB baseline)
      // together — see "round trips" in program-summary.test.ts, which pins
      // that overlap directly.
      name: "GET /api/programs/[id]/summary",
      budget: 4,
      run: () => {
        db = createDbMock({
          Program: {
            data: {
              id: "prog-1", name: "Block", description: null, goal: null,
              isActive: true, isArchived: false, completedAt: null,
              createdAt: "2026-01-01T00:00:00.000Z", weekFocus: null,
              sessions: [{ id: "sess-1", name: "Day 1" }],
            },
          },
          ScheduledSession: { data: [] },
          WorkoutLog: { data: [] },
        });
        return programSummary.GET(
          request("/api/programs/prog-1/summary"),
          { params: Promise.resolve({ id: "prog-1" }) },
        );
      },
    },
    {
      // The plan lives entirely on the Program row — no schedule, no
      // WorkoutLog history — so one query is genuinely enough here.
      name: "GET /api/programs/[id]/progression",
      budget: 1,
      run: () => {
        db = createDbMock({
          Program: {
            data: {
              id: "prog-1", name: "Block", description: null,
              isActive: true, isArchived: false, completedAt: null, weekFocus: null,
              sessions: [{ exercises: [{ name: "Back Squat", ephemeral: false }] }],
            },
          },
        });
        return programProgression.GET(
          request("/api/programs/prog-1/progression"),
          { params: Promise.resolve({ id: "prog-1" }) },
        );
      },
    },
  ];

  for (const { name, budget, run } of routes) {
    it(`${name} costs at most ${budget} round trip${budget === 1 ? "" : "s"}`, async () => {
      const res = await run();
      expect(res.status).toBe(200);
      expect(db.queries.length).toBeLessThanOrEqual(budget);
    });
  }
});

describe("independent reads overlap", () => {
  it("issues both of the calendar's reads before either comes back", async () => {
    // The gate stands in for the network: while it is held, nothing has
    // returned. Whatever the route managed to issue in that time is what it
    // issued without waiting.
    const gate = deferred();
    db = createDbMock({ ScheduledSession: { data: [] }, WorkoutLog: { data: [] } }, { gate: gate.promise });

    const pending = schedule.GET(request("/api/schedule"), undefined);
    await settle();

    // Both are in flight together. Written as `await a; await b` this would be
    // 1 here — and 90ms slower in Sydney.
    expect(db.queries.map((q) => q.table)).toEqual(["ScheduledSession", "WorkoutLog"]);

    gate.release();
    expect((await pending).status).toBe(200);
  });
});

describe("payload shape", () => {
  /** The `select(...)` argument of the first chain against a table. */
  function selectFor(table: string): string {
    const query = db.queriesFor(table)[0];
    const select = query?.ops.find((op) => op.method === "select");
    return String(select?.args[0] ?? "");
  }

  it("never asks a table for every column", async () => {
    // `*` is how a payload grows without anyone deciding to grow it: a column
    // added for one screen is then shipped to every screen that reads the table.
    await programs.GET(request("/api/programs"), undefined);
    expect(selectFor("Program")).not.toMatch(/\*/);
  });

  it("keeps exercises out of the calendar's program list", async () => {
    // The calendar builds a session picker from this. Asking for the full shape
    // pulls every exercise of every session — the whole program library — to
    // render a dropdown of names.
    await programs.GET(request("/api/programs?shape=summary"), undefined);
    const select = selectFor("Program");
    expect(select).toContain("sessions:Session");
    expect(select).not.toContain("Exercise");
  });

  it("still gives the program editor its exercises", async () => {
    // The other half of the same rule: trimming the summary must not trim the
    // shape the editor depends on.
    await programs.GET(request("/api/programs"), undefined);
    expect(selectFor("Program")).toContain("exercises:Exercise");
  });
});

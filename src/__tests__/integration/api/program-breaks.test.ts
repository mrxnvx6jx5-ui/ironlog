// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDbMock, jsonRequest, TEST_USER_ID, type DbMock } from "./harness";

/**
 * POST /api/programs/[id]/breaks — injury/holiday breaks.
 *
 * Creating one pushes every not-yet-trained ScheduledSession dated on or
 * after the break's start out past it, resuming on the Monday of the week
 * FOLLOWING the break's end date (see shiftPastBreak in
 * lib/programs/schedule.ts, which this exercises end to end through the
 * route rather than only at the unit level).
 */

let currentUserId: string | null = TEST_USER_ID;
let db: DbMock = createDbMock();

vi.mock("@clerk/nextjs/server", () => ({
  auth: () => Promise.resolve({ userId: currentUserId }),
}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => db.client }));

const { POST } = await import("@/app/api/programs/[id]/breaks/route");

const PROGRAM_ID = "prog-1";
const CONTEXT = { params: Promise.resolve({ id: PROGRAM_ID }) };

function program(over: Record<string, unknown> = {}) {
  return { id: PROGRAM_ID, isActive: true, isArchived: false, completedAt: null, ...over };
}

// A 3-session/week program (Mon/Wed/Fri), matching weekdayLayout(3).
const sessions = [
  { id: "sess-0", order: 0 }, // Monday
  { id: "sess-1", order: 1 }, // Wednesday
  { id: "sess-2", order: 2 }, // Friday
];

const post = (body: Record<string, unknown>) =>
  POST(jsonRequest({ startDate: "2026-07-08", endDate: "2026-07-08", ...body }), CONTEXT);

function updatedDates(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const q of db.queriesFor("ScheduledSession")) {
    const update = q.ops.find((op) => op.method === "update");
    const eq = q.ops.find((op) => op.method === "eq" && op.args[0] === "id");
    if (update && eq) out[String(eq.args[1])] = (update.args[0] as { date: string }).date;
  }
  return out;
}

beforeEach(() => {
  currentUserId = TEST_USER_ID;
  db = createDbMock({
    Program: { data: program() },
    Session: { data: sessions },
    ScheduledSession: {
      data: [
        { id: "a", sessionId: "sess-0", date: "2026-07-06" }, // Mon, week 1
        { id: "b", sessionId: "sess-1", date: "2026-07-08" }, // Wed, week 1 — inside the break
        { id: "c", sessionId: "sess-2", date: "2026-07-10" }, // Fri, week 1
        { id: "d", sessionId: "sess-0", date: "2026-07-13" }, // Mon, week 2
      ],
    },
    WorkoutLog: { data: [] },
    ProgramBreak: { data: { id: "brk-1", programId: PROGRAM_ID, startDate: "2026-07-08", endDate: "2026-07-08" } },
  });
});

describe("POST /api/programs/[id]/breaks", () => {
  it("shifts every affected session out, continuing the weekday pattern", async () => {
    // Break is a single day, Wed 8 Jul -> resume Mon 13 Jul.
    const res = await post({});
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.resumesOn).toBe("2026-07-13");
    expect(body.sessionsMoved).toBe(4);

    const dates = updatedDates();
    expect(dates.a).toBe("2026-07-13"); // Mon, week 1 -> resume Monday
    expect(dates.b).toBe("2026-07-15"); // Wed, week 1 -> still Wednesday
    expect(dates.c).toBe("2026-07-17"); // Fri, week 1 -> still Friday
    expect(dates.d).toBe("2026-07-20"); // Mon, week 2 -> one week later
  });

  it("creates the break record with the submitted dates and reason", async () => {
    await post({ reason: "Achilles tendonitis" });
    const insert = db
      .queriesFor("ProgramBreak")
      .flatMap((q) => q.ops)
      .find((op) => op.method === "insert");
    expect(insert?.args[0]).toMatchObject({
      programId: PROGRAM_ID, startDate: "2026-07-08", endDate: "2026-07-08", reason: "Achilles tendonitis",
    });
  });

  it("leaves an already-trained session where it is", async () => {
    db = createDbMock({
      Program: { data: program() },
      Session: { data: sessions },
      ScheduledSession: {
        data: [{ id: "b", sessionId: "sess-1", date: "2026-07-08" }],
      },
      // A WorkoutLog for sess-1 on 8 Jul — that slot was actually trained.
      WorkoutLog: { data: [{ id: "log-1", sessionId: "sess-1", date: "2026-07-08T10:00:00.000Z" }] },
      ProgramBreak: { data: { id: "brk-1" } },
    });
    const res = await post({});
    const body = await res.json();
    expect(body.sessionsMoved).toBe(0);
    expect(Object.keys(updatedDates())).toHaveLength(0);
  });

  it("is a no-op shift when nothing is scheduled on or after the break", async () => {
    db = createDbMock({
      Program: { data: program() },
      Session: { data: sessions },
      ScheduledSession: { data: [] },
      WorkoutLog: { data: [] },
      ProgramBreak: { data: { id: "brk-1" } },
    });
    const res = await post({});
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.sessionsMoved).toBe(0);
  });

  it("rejects an end date before the start date", async () => {
    const res = await post({ startDate: "2026-07-10", endDate: "2026-07-08" });
    expect(res.status).toBe(422);
  });

  it("refuses a break on an inactive program", async () => {
    db = createDbMock({
      Program: { data: program({ isActive: false }) },
      Session: { data: sessions },
    });
    const res = await post({});
    expect(res.status).toBe(422);
  });

  it("404s for a program that doesn't exist or isn't this athlete's", async () => {
    db = createDbMock({ Program: { data: null } });
    const res = await post({});
    expect(res.status).toBe(404);
  });

  it("scopes the program lookup to the signed-in athlete", async () => {
    await post({});
    expect(db.scopedBy("Program", "userId", TEST_USER_ID)).toBe(true);
  });

  it("refuses a signed-out request", async () => {
    currentUserId = null;
    const res = await post({});
    expect(res.status).toBe(401);
  });
});

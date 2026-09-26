// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDbMock, TEST_USER_ID } from "./harness";

/**
 * The calendar's read, and the day window that keeps it small.
 *
 * The window exists because /today draws one day but was being sent the whole
 * block — every scheduled session, each carrying its program's progression
 * detail. The subtle part, and the reason this has a test: the week number is
 * derived from the program's EARLIEST scheduled day, so the window has to be
 * applied to the response and not to the query. Push it into SQL and every
 * windowed request cheerfully reports itself as week 1.
 *
 * The other property worth pinning is that the schedule and the completion logs
 * are issued together. Run in series they are two round trips to Singapore in
 * front of the first screen an athlete sees.
 */

let currentUserId: string | null = TEST_USER_ID;
let db = createDbMock();

vi.mock("@clerk/nextjs/server", () => ({
  auth: () => Promise.resolve({ userId: currentUserId }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => db.client,
}));

const { GET, DELETE } = await import("@/app/api/schedule/route");

const program = {
  id: "prog-1",
  name: "Hypertrophy Block",
  // Four declared weeks, so a week number is something the response can get wrong.
  weekFocus: [
    { week: 1, focus: "Accumulation", detail: "Build volume." },
    { week: 2, focus: "Accumulation", detail: "Add a set." },
    { week: 3, focus: "Intensification", detail: "Add load." },
    { week: 4, focus: "Deload", detail: "Back off." },
  ],
  description: null,
  isArchived: false,
  completedAt: null,
};

// A block starting Monday 5 Jan, with a session in each of its first three weeks.
const scheduled = [
  { id: "s1", date: "2026-01-05", sessionId: "sess-1", session: { name: "Lower A", program } },
  { id: "s2", date: "2026-01-12", sessionId: "sess-2", session: { name: "Upper A", program } },
  { id: "s3", date: "2026-01-19", sessionId: "sess-3", session: { name: "Lower B", program } },
];

function request(query = ""): Request {
  return new Request(`https://ironlog.test/api/schedule${query}`);
}

type Row = { id: string; date: string; week: number | null; focus: string | null };

async function scheduleFor(query: string): Promise<Row[]> {
  const res = await GET(request(query), undefined);
  expect(res.status).toBe(200);
  const body = (await res.json()) as { scheduled: Row[] };
  return body.scheduled;
}

beforeEach(() => {
  currentUserId = TEST_USER_ID;
  db = createDbMock({
    ScheduledSession: { data: scheduled },
    WorkoutLog: { data: [] },
  });
});

describe("GET /api/schedule", () => {
  it("returns the whole block when no window is asked for", async () => {
    const rows = await scheduleFor("");
    expect(rows.map((r) => r.date)).toEqual(["2026-01-05", "2026-01-12", "2026-01-19"]);
  });

  it("numbers the weeks from the block's start", async () => {
    const rows = await scheduleFor("");
    expect(rows.map((r) => r.week)).toEqual([1, 2, 3]);
  });

  it("keeps those week numbers when only one day is asked for", async () => {
    // The whole point: week 3 stays week 3, rather than becoming week 1 because
    // it is the only row the caller wanted.
    const rows = await scheduleFor("?from=2026-01-19&to=2026-01-19");
    expect(rows).toHaveLength(1);
    expect(rows[0].date).toBe("2026-01-19");
    expect(rows[0].week).toBe(3);
    expect(rows[0].focus).toBe("Intensification");
  });

  it("windows to a range, not just a single day", async () => {
    const rows = await scheduleFor("?from=2026-01-12&to=2026-01-19");
    expect(rows.map((r) => r.date)).toEqual(["2026-01-12", "2026-01-19"]);
  });

  it("ignores a window that isn't a date rather than returning nothing", async () => {
    const rows = await scheduleFor("?from=last-tuesday&to=");
    expect(rows).toHaveLength(3);
  });

  it("reads the schedule and the completion logs in one round trip, not two", async () => {
    await scheduleFor("");
    // Both chains exist, and neither waited for the other: the route awaits a
    // single Promise.all, so the second query is issued before the first
    // resolves. The recorded order is what proves they were both started.
    expect(db.queriesFor("ScheduledSession")).toHaveLength(1);
    expect(db.queriesFor("WorkoutLog")).toHaveLength(1);
    expect(db.queries.map((q) => q.table)).toEqual(["ScheduledSession", "WorkoutLog"]);
  });

  it("scopes both reads to the signed-in athlete", async () => {
    await scheduleFor("");
    expect(db.scopedBy("ScheduledSession", "userId", TEST_USER_ID)).toBe(true);
    expect(db.scopedBy("WorkoutLog", "userId", TEST_USER_ID)).toBe(true);
  });

  it("refuses a signed-out request", async () => {
    currentUserId = null;
    const res = await GET(request(), undefined);
    expect(res.status).toBe(401);
  });
});

describe("DELETE /api/schedule", () => {
  // The mechanism behind the calendar's "remove" button — one action for both
  // a session on the program's default schedule and one pulled in via "Add",
  // since both are the same ScheduledSession row.
  const del = (body: unknown) =>
    DELETE(new Request("https://ironlog.test/api/schedule", { method: "DELETE", body: JSON.stringify(body) }), undefined);

  it("unschedules the day", async () => {
    const res = await del({ id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" });
    expect(res.status).toBe(200);
  });

  it("scopes the delete to the signed-in athlete", async () => {
    await del({ id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" });
    expect(db.scopedBy("ScheduledSession", "userId", TEST_USER_ID)).toBe(true);
    expect(db.scopedBy("ScheduledSession", "id", "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa")).toBe(true);
  });

  it("rejects a malformed id", async () => {
    expect((await del({ id: "not-a-uuid" })).status).toBe(422);
  });

  it("refuses a signed-out request", async () => {
    currentUserId = null;
    expect((await del({ id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" })).status).toBe(401);
  });
});

// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDbMock, TEST_USER_ID, type DbMock } from "./harness";

/**
 * GET /api/programs/[id]/progression — the planned side of a program, read
 * straight off its stored description. Unlike /summary, this needs no
 * WorkoutLog history at all, so it works identically for a program that has
 * never been trained and one archived months ago; the single behavioural
 * question worth pinning is which exercises make the cut.
 */

let currentUserId: string | null = TEST_USER_ID;
let db: DbMock = createDbMock();

vi.mock("@clerk/nextjs/server", () => ({
  auth: () => Promise.resolve({ userId: currentUserId }),
}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => db.client }));

const { GET } = await import("@/app/api/programs/[id]/progression/route");

const CONTEXT = { params: Promise.resolve({ id: "prog-1" }) };
const call = () => GET(new Request("https://ironlog.test/api/programs/prog-1/progression"), CONTEXT);

const PROGRESSION_TAIL =
  "\n\nProgression:\nBACK SQUAT (Lower A, best 82.5kg): Wk1 3x5 @75kg; Wk2 3x5 @77.5kg; Wk3 DELOAD 2x5 @60kg. " +
  "CHIN-UP (Upper B, bodyweight): Wk1 4x5 bodyweight; Wk2 4x6; Wk3 DELOAD 2x5 easy.";

function program(over: Record<string, unknown> = {}) {
  return {
    id: "prog-1",
    name: "Test Block",
    description: `A 3-week block.${PROGRESSION_TAIL}`,
    isActive: true,
    isArchived: false,
    completedAt: null,
    weekFocus: null,
    sessions: [
      { exercises: [{ name: "Back Squat", ephemeral: false }, { name: "Glute Bridge", ephemeral: false }] },
      { exercises: [{ name: "Chin-up", ephemeral: false }, { name: "Added Mid-Workout", ephemeral: true }] },
    ],
    ...over,
  };
}

beforeEach(() => {
  currentUserId = TEST_USER_ID;
  db = createDbMock({ Program: { data: program() } });
});

describe("shape", () => {
  it("returns a ladder only for exercises the plan actually names", async () => {
    const res = await call();
    expect(res.status).toBe(200);
    const body = await res.json();
    const names = body.exercises.map((e: { name: string }) => e.name);
    // Glute Bridge has no per-week line in the progression text — not shown.
    expect(names).toContain("Back Squat");
    expect(names).toContain("Chin-up");
    expect(names).not.toContain("Glute Bridge");
  });

  it("excludes an ephemeral (mid-workout) addition even if its name happened to match", async () => {
    const res = await call();
    const body = await res.json();
    expect(body.exercises.map((e: { name: string }) => e.name)).not.toContain("Added Mid-Workout");
  });

  it("carries load for a loaded lift and null load for a bodyweight one", async () => {
    const res = await call();
    const body = await res.json();
    const squat = body.exercises.find((e: { name: string }) => e.name === "Back Squat");
    const chin = body.exercises.find((e: { name: string }) => e.name === "Chin-up");
    expect(squat.ladder.map((w: { load: number | null }) => w.load)).toEqual([75, 77.5, 60]);
    expect(chin.ladder.every((w: { load: number | null }) => w.load === null)).toBe(true);
  });

  it("degrades to an empty exercise list for a program with no sessions", async () => {
    db = createDbMock({ Program: { data: program({ sessions: [] }) } });
    const res = await call();
    const body = await res.json();
    expect(body.exercises).toEqual([]);
  });

  it("degrades to an empty list when the description names no per-week plan", async () => {
    db = createDbMock({ Program: { data: program({ description: "A plain block with no progression text." }) } });
    const res = await call();
    const body = await res.json();
    expect(body.exercises).toEqual([]);
  });
});

describe("works at every lifecycle status", () => {
  it.each(["active", "completed", "archived", "inactive"] as const)("answers for a(n) %s program", async (status) => {
    const over =
      status === "completed" ? { isActive: false, completedAt: "2026-01-01T00:00:00.000Z" }
      : status === "archived" ? { isActive: false, isArchived: true }
      : status === "inactive" ? { isActive: false }
      : {};
    db = createDbMock({ Program: { data: program(over) } });
    const res = await call();
    expect(res.status).toBe(200);
  });
});

describe("ownership", () => {
  it("404s for a program that doesn't exist or isn't this athlete's", async () => {
    db = createDbMock({ Program: { data: null } });
    const res = await call();
    expect(res.status).toBe(404);
  });

  it("scopes the lookup to the signed-in athlete", async () => {
    await call();
    expect(db.scopedBy("Program", "userId", TEST_USER_ID)).toBe(true);
  });

  it("refuses a signed-out request", async () => {
    currentUserId = null;
    const res = await call();
    expect(res.status).toBe(401);
  });

  it("costs exactly one round trip", async () => {
    await call();
    expect(db.queries).toHaveLength(1);
  });
});

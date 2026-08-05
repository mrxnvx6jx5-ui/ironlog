import { describe, expect, it } from "vitest";
import { buildProgramBrief, type ProgramRow } from "@/lib/programs/program-brief";

/**
 * This projection is a cost and privacy boundary as much as a data shape: what
 * it forwards is what gets billed as input on every generation and handed to a
 * third party. The leakage tests below are the point of the module.
 */

/** A row shaped like the AI route's query result, plus the columns we must drop. */
function programRow(over: Record<string, unknown> = {}) {
  return {
    name: "Winter Block",
    goal: "strength",
    sessions: [
      {
        name: "Lower A",
        dayOfWeek: 1,
        order: 0,
        exercises: [
          { name: "Back Squat", role: "core", sets: 5, reps: "5", loadTarget: 100, order: 0, ephemeral: false },
        ],
      },
    ],
    ...over,
  } as ProgramRow;
}

describe("buildProgramBrief", () => {
  it("keeps what the model can act on", () => {
    expect(buildProgramBrief(programRow())).toEqual({
      name: "Winter Block",
      goal: "strength",
      sessions: [
        {
          name: "Lower A",
          dayOfWeek: 1,
          exercises: [{ name: "Back Squat", role: "core", sets: 5, reps: "5", loadTarget: 100 }],
        },
      ],
    });
  });

  it("never forwards identifiers or row metadata, even when the query over-selects", () => {
    // Simulates a future `select(*)` regression: extra columns must be dropped
    // by the projection, not passed through because they happened to be there.
    const leaky = programRow({
      id: "prog-uuid",
      userId: "user_123",
      createdAt: "2026-01-01T00:00:00Z",
      sessions: [
        {
          id: "sess-uuid",
          programId: "prog-uuid",
          userId: "user_123",
          createdAt: "2026-01-01T00:00:00Z",
          isFreestyle: false,
          name: "Lower A",
          order: 0,
          exercises: [
            {
              id: "ex-uuid",
              sessionId: "sess-uuid",
              sectionId: "sec-uuid",
              libraryExerciseId: "lib-uuid",
              name: "Back Squat",
              sets: 5,
              reps: "5",
              order: 0,
              ephemeral: false,
            },
          ],
        },
      ],
    });

    const serialised = JSON.stringify(buildProgramBrief(leaky));
    for (const leaked of [
      "prog-uuid", "sess-uuid", "ex-uuid", "sec-uuid", "lib-uuid",
      "user_123", "createdAt", "userId", "sessionId", "libraryExerciseId",
      "isFreestyle", "ephemeral",
    ]) {
      expect(serialised, `${leaked} reached the prompt`).not.toContain(leaked);
    }
  });

  it("excludes mid-workout additions, which aren't part of the template", () => {
    const brief = buildProgramBrief(
      programRow({
        sessions: [
          {
            name: "Lower A",
            order: 0,
            exercises: [
              { name: "Back Squat", sets: 5, reps: "5", order: 0, ephemeral: false },
              { name: "Added mid-set", sets: 3, reps: "10", order: 1, ephemeral: true },
            ],
          },
        ],
      }),
    );
    expect(brief?.sessions[0].exercises.map((e) => e.name)).toEqual(["Back Squat"]);
  });

  it("carries ordering as array position rather than an order field", () => {
    const brief = buildProgramBrief(
      programRow({
        sessions: [
          { name: "Day 2", order: 1, exercises: [{ name: "Bench Press", order: 1 }, { name: "Row", order: 0 }] },
          { name: "Day 1", order: 0, exercises: [] },
        ],
      }),
    );
    expect(brief?.sessions.map((s) => s.name)).toEqual(["Day 1", "Day 2"]);
    expect(brief?.sessions[1].exercises.map((e) => e.name)).toEqual(["Row", "Bench Press"]);
    expect(JSON.stringify(brief)).not.toContain("order");
  });

  it("sorts rows with no order last instead of treating them as first", () => {
    const brief = buildProgramBrief(
      programRow({
        sessions: [
          { name: "Unordered", exercises: [] },
          { name: "First", order: 0, exercises: [] },
        ],
      }),
    );
    expect(brief?.sessions.map((s) => s.name)).toEqual(["First", "Unordered"]);
  });

  it("omits absent fields rather than emitting nulls that cost tokens", () => {
    const brief = buildProgramBrief(
      programRow({
        sessions: [
          {
            name: "Lower A",
            order: 0,
            exercises: [{ name: "Back Squat", role: null, sets: null, reps: null, loadTarget: null, order: 0 }],
          },
        ],
      }),
    );
    expect(brief?.sessions[0].exercises[0]).toEqual({ name: "Back Squat" });
    expect(brief?.sessions[0]).not.toHaveProperty("dayOfWeek");
  });

  it("treats a zero load target as absent", () => {
    const brief = buildProgramBrief(
      programRow({
        sessions: [{ name: "S", order: 0, exercises: [{ name: "Plank", loadTarget: 0, order: 0 }] }],
      }),
    );
    expect(brief?.sessions[0].exercises[0]).not.toHaveProperty("loadTarget");
  });

  it("drops unnamed exercises and sessions, which say nothing actionable", () => {
    const brief = buildProgramBrief(
      programRow({
        sessions: [
          { name: "  ", order: 0, exercises: [] },
          { name: "Lower A", order: 1, exercises: [{ name: "", sets: 3 }, { name: "Squat", sets: 3 }] },
        ],
      }),
    );
    expect(brief?.sessions.map((s) => s.name)).toEqual(["Lower A"]);
    expect(brief?.sessions[0].exercises.map((e) => e.name)).toEqual(["Squat"]);
  });

  it("returns null when there is no program", () => {
    expect(buildProgramBrief(null)).toBeNull();
    expect(buildProgramBrief(undefined)).toBeNull();
  });

  it("returns null for a program carrying no signal at all", () => {
    expect(buildProgramBrief({ name: null, goal: null, sessions: [] })).toBeNull();
  });

  it("still reports a named program whose sessions failed to join", () => {
    // Degrades to a thinner brief rather than dropping the program entirely.
    expect(buildProgramBrief({ name: "Winter Block", goal: null, sessions: null })).toEqual({
      name: "Winter Block",
      goal: null,
      sessions: [],
    });
  });

  it("survives null entries inside the joined arrays", () => {
    const brief = buildProgramBrief({
      name: "P",
      goal: null,
      sessions: [null, { name: "S", order: 0, exercises: [null, { name: "Squat", order: 0 }] }],
    } as unknown as ProgramRow);
    expect(brief?.sessions[0].exercises.map((e) => e.name)).toEqual(["Squat"]);
  });

  it("does not mutate the caller's rows while sorting", () => {
    const row = programRow({
      sessions: [
        { name: "B", order: 1, exercises: [] },
        { name: "A", order: 0, exercises: [] },
      ],
    }) as { sessions: Array<{ name: string }> };
    buildProgramBrief(row as ProgramRow);
    expect(row.sessions.map((s) => s.name)).toEqual(["B", "A"]);
  });
});

import { describe, expect, it } from "vitest";
import {
  buildSessionSummary,
  completionRatio,
  type SummaryExerciseRow,
  type SummarySetRow,
} from "@/lib/workout/session-summary";

const SQUAT: SummaryExerciseRow = { id: "e1", name: "Back Squat", sets: 3, reps: "5", loadTarget: 72.5, order: 0 };
const BENCH: SummaryExerciseRow = { id: "e2", name: "Bench Press", sets: 3, reps: "5", loadTarget: 77.5, order: 1 };

function set(over: Partial<SummarySetRow> = {}): SummarySetRow {
  return { exerciseId: "e1", setNumber: 1, reps: 5, load: 72.5, rpe: null, ...over };
}

describe("buildSessionSummary", () => {
  it("totals sets, reps and volume across the session", () => {
    const sets = [
      set({ setNumber: 1 }), set({ setNumber: 2 }), set({ setNumber: 3 }),
      set({ exerciseId: "e2", setNumber: 1, load: 77.5 }),
    ];
    const s = buildSessionSummary([SQUAT, BENCH], sets, new Map());
    expect(s.totals).toMatchObject({
      exercises: 2,
      sets: 4,
      reps: 20,
      // Squat 3×5×72.5 = 1087.5 → 1088, bench 5×77.5 = 387.5 → 388.
      // The total sums the ROUNDED per-exercise figures rather than rounding
      // the raw sum, so the header equals the cards beneath it — 1475 would be
      // truer arithmetic and wrong on screen.
      volumeKg: 1476,
      topLoad: 77.5,
    });
  });

  it("keeps each exercise's sets in order and in program order", () => {
    const sets = [
      set({ exerciseId: "e2", setNumber: 1, load: 77.5 }),
      set({ setNumber: 2 }), set({ setNumber: 1 }),
    ];
    const s = buildSessionSummary([SQUAT, BENCH], sets, new Map());
    expect(s.exercises.map((e) => e.name)).toEqual(["Back Squat", "Bench Press"]);
    expect(s.exercises[0].sets.map((x) => x.setNumber)).toEqual([1, 2]);
  });

  it("omits exercises that were skipped rather than listing them as failures", () => {
    // A summary is a record of the session, not a compliance report.
    const s = buildSessionSummary([SQUAT, BENCH], [set()], new Map());
    expect(s.exercises.map((e) => e.name)).toEqual(["Back Squat"]);
    expect(s.totals.exercises).toBe(1);
  });

  it("carries the prescription alongside what was done", () => {
    const s = buildSessionSummary([SQUAT], [set({ load: 70 })], new Map());
    expect(s.exercises[0].programmed).toEqual({ sets: 3, reps: "5", loadTarget: 72.5 });
    expect(s.exercises[0].topLoad).toBe(70);
  });
});

describe("personal bests", () => {
  it("flags a lift that beat its previous best", () => {
    const s = buildSessionSummary([SQUAT], [set({ load: 80 })], new Map([["Back Squat", 75]]));
    expect(s.exercises[0]).toMatchObject({ isPB: true, previousBest: 75 });
    expect(s.personalBests).toEqual(["Back Squat"]);
  });

  it("does not flag equalling the previous best", () => {
    const s = buildSessionSummary([SQUAT], [set({ load: 75 })], new Map([["Back Squat", 75]]));
    expect(s.exercises[0].isPB).toBe(false);
    expect(s.personalBests).toEqual([]);
  });

  it("does not call a first-ever session a PB", () => {
    // Nothing to beat — a badge here would make the badge meaningless.
    const s = buildSessionSummary([SQUAT], [set({ load: 100 })], new Map());
    expect(s.exercises[0]).toMatchObject({ isPB: false, previousBest: null });
  });

  it("does not flag bodyweight work with no load", () => {
    const s = buildSessionSummary([SQUAT], [set({ load: 0 })], new Map([["Back Squat", 75]]));
    expect(s.exercises[0].isPB).toBe(false);
    expect(s.exercises[0].topLoad).toBeNull();
  });
});

describe("estimated 1RM", () => {
  it("takes the best set by estimate, not simply the heaviest", () => {
    // 5 × 100kg is a better set than 1 × 105kg, and the number should say so.
    const sets = [
      set({ setNumber: 1, reps: 5, load: 100 }),
      set({ setNumber: 2, reps: 1, load: 105 }),
    ];
    const s = buildSessionSummary([SQUAT], sets, new Map());
    expect(s.exercises[0].estimated1RM).toBeGreaterThan(110);
  });

  it("is null with no loaded set to estimate from", () => {
    const s = buildSessionSummary([SQUAT], [set({ load: 0, reps: 10 })], new Map());
    expect(s.exercises[0].estimated1RM).toBeNull();
  });
});

describe("completionRatio", () => {
  it("compares logged working sets against what was programmed", () => {
    const sets = [set({ setNumber: 1 }), set({ setNumber: 2 })];
    const summary = buildSessionSummary([SQUAT, BENCH], sets, new Map());
    // 2 of 6 programmed across both exercises.
    expect(completionRatio(summary, [SQUAT, BENCH])).toEqual({ done: 2, programmed: 6, pct: 33 });
  });

  it("has no percentage when nothing was programmed", () => {
    const summary = buildSessionSummary([], [], new Map());
    expect(completionRatio(summary, []).pct).toBeNull();
  });

  it("reports over 100% when extra sets were done", () => {
    const sets = Array.from({ length: 4 }, (_, i) => set({ setNumber: i + 1 }));
    const summary = buildSessionSummary([SQUAT], sets, new Map());
    expect(completionRatio(summary, [SQUAT]).pct).toBe(133);
  });
});

describe("feedback", () => {
  it("passes feedback through untouched", () => {
    const fb = {
      energyLevel: 4, sleepQuality: 3, soreness: 2, motivation: 5,
      perceivedDifficulty: 3, notes: "felt strong",
    };
    expect(buildSessionSummary([SQUAT], [set()], new Map(), fb).feedback).toEqual(fb);
  });

  it("is null when none was recorded", () => {
    expect(buildSessionSummary([SQUAT], [set()], new Map()).feedback).toBeNull();
  });
});

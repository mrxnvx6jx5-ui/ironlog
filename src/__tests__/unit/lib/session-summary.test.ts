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
      totalVolumeKg: 1476,
      warmupSets: 0,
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
    expect(s.exercises[0].programmed).toEqual({
      sets: 3, reps: "5", durationSeconds: null, distanceMeters: null, loadTarget: 72.5,
    });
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

describe("warm-up sets", () => {
  const ramp = [
    { exerciseId: "e1", setNumber: 1, reps: 5, load: 50, rpe: null, warmup: true },
    { exerciseId: "e1", setNumber: 2, reps: 4, load: 60, rpe: null, warmup: true },
  ];
  const working = [
    set({ setNumber: 1, load: 72.5 }),
    set({ setNumber: 2, load: 72.5 }),
  ];

  it("keeps the ramp separate from the working sets", () => {
    const s = buildSessionSummary([SQUAT], [...ramp, ...working], new Map());
    expect(s.exercises[0].sets).toHaveLength(2);
    expect(s.exercises[0].warmupSets.map((w) => `${w.reps}x${w.load}`)).toEqual(["5x50", "4x60"]);
  });

  it("counts only working sets in the set total", () => {
    const s = buildSessionSummary([SQUAT], [...ramp, ...working], new Map());
    // 4 rows logged, 2 of them a ramp.
    expect(s.totals.sets).toBe(2);
    expect(s.totals.warmupSets).toBe(2);
  });

  it("headlines working volume and offers the ramp-inclusive figure beside it", () => {
    const s = buildSessionSummary([SQUAT], [...ramp, ...working], new Map());
    expect(s.totals.volumeKg).toBe(725);            // 2 x 5 x 72.5
    expect(s.totals.totalVolumeKg).toBe(725 + 490); // + 5x50 + 4x60
  });

  it("never lets a ramp set become a PB or move the top load", () => {
    // A heavy-looking warm-up row must not beat the working sets.
    const misleading = [
      { exerciseId: "e1", setNumber: 1, reps: 1, load: 200, rpe: null, warmup: true },
      set({ setNumber: 1, load: 72.5 }),
    ];
    const s = buildSessionSummary([SQUAT], misleading, new Map([["Back Squat", 100]]));
    expect(s.exercises[0].topLoad).toBe(72.5);
    expect(s.exercises[0].isPB).toBe(false);
    expect(s.personalBests).toEqual([]);
  });

  it("does not let a ramp set inflate the estimated 1RM", () => {
    const misleading = [
      { exerciseId: "e1", setNumber: 1, reps: 10, load: 200, rpe: null, warmup: true },
      set({ setNumber: 1, reps: 5, load: 72.5 }),
    ];
    const s = buildSessionSummary([SQUAT], misleading, new Map());
    expect(s.exercises[0].estimated1RM).toBeLessThan(100);
  });

  it("does not count a ramp toward adherence", () => {
    const s = buildSessionSummary([SQUAT], [...ramp, ...working], new Map());
    expect(completionRatio(s, [SQUAT])).toEqual({ done: 2, programmed: 3, pct: 67 });
  });

  it("treats an absent flag as a working set, so existing history is unchanged", () => {
    const legacy = [set({ setNumber: 1 }), set({ setNumber: 2 })];
    const s = buildSessionSummary([SQUAT], legacy, new Map());
    expect(s.totals.sets).toBe(2);
    expect(s.totals.warmupSets).toBe(0);
    expect(s.totals.totalVolumeKg).toBe(s.totals.volumeKg);
  });
});

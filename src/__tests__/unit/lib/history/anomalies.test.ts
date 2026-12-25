import { describe, expect, it } from "vitest";
import { detectAnomalies, type LoggedSet } from "@/lib/history/anomalies";

let seq = 0;
function nextId(): string {
  seq += 1;
  return `set-${seq}`;
}

/** A working set with sensible defaults; override what the scenario needs. */
function makeSet(overrides: Partial<LoggedSet> & { workoutId: string; date: string; exerciseName: string }): LoggedSet {
  return {
    id: nextId(),
    setNumber: 1,
    reps: 5,
    load: 100,
    warmup: false,
    durationSeconds: null,
    distanceMeters: null,
    side: null,
    correctedAt: null,
    confirmedAt: null,
    ...overrides,
  };
}

const DATES = Array.from({ length: 20 }, (_, i) => `2026-01-${String(i + 1).padStart(2, "0")}T10:00:00.000Z`);

describe("detectAnomalies — Rule A (nearby sessions), common slips", () => {
  it("flags an extra digit and suggests dividing by 10", () => {
    const sets: LoggedSet[] = [];
    for (let i = 0; i < 11; i++) {
      const load = i === 5 ? 1000 : 100;
      sets.push(makeSet({ workoutId: `w${i}`, date: DATES[i], exerciseName: "Bench Press", load }));
    }

    const flags = detectAnomalies(sets);
    expect(flags).toHaveLength(1);
    expect(flags[0]).toMatchObject({
      workoutId: "w5",
      exerciseName: "Bench Press",
      load: 1000,
      rule: "nearby-sessions",
      direction: "high",
    });
    expect(flags[0].baseline).toBeCloseTo(116.7, 1);
    expect(flags[0].suggestion).toEqual({ load: 100, reason: "extra-digit" });
  });

  it("flags a missing digit and suggests multiplying by 10", () => {
    const sets: LoggedSet[] = [];
    for (let i = 0; i < 11; i++) {
      const load = i === 5 ? 10 : 100;
      sets.push(makeSet({ workoutId: `w${i}`, date: DATES[i], exerciseName: "Bench Press", load }));
    }

    const flags = detectAnomalies(sets);
    expect(flags).toHaveLength(1);
    expect(flags[0]).toMatchObject({ load: 10, rule: "nearby-sessions", direction: "low" });
    expect(flags[0].suggestion).toEqual({ load: 100, reason: "missing-digit" });
  });

  it("flags pounds entered as kilos and suggests converting", () => {
    const sets: LoggedSet[] = [];
    for (let i = 0; i < 11; i++) {
      const load = i === 5 ? 220 : 100;
      sets.push(makeSet({ workoutId: `w${i}`, date: DATES[i], exerciseName: "Bench Press", load }));
    }

    const flags = detectAnomalies(sets);
    expect(flags).toHaveLength(1);
    expect(flags[0]).toMatchObject({ load: 220, rule: "nearby-sessions", direction: "high" });
    expect(flags[0].suggestion).toEqual({ load: 100, reason: "pounds-as-kilos" });
  });

  it("does not flag steady progress over a year", () => {
    const loads = [60, 62.5, 65, 67.5, 70, 72.5, 75, 77.5, 80, 82.5, 85];
    const sets = loads.map((load, i) => makeSet({ workoutId: `w${i}`, date: DATES[i], exerciseName: "Squat", load }));

    expect(detectAnomalies(sets)).toHaveLength(0);
  });

  it("does not flag a deload week", () => {
    const sets: LoggedSet[] = [];
    for (let i = 0; i < 11; i++) {
      const load = i === 5 ? 55 : 100;
      sets.push(makeSet({ workoutId: `w${i}`, date: DATES[i], exerciseName: "Deadlift", load }));
    }

    expect(detectAnomalies(sets)).toHaveLength(0);
  });

  it("flags every set in a workout logged wrong, against the surrounding sessions", () => {
    const sets: LoggedSet[] = [];
    for (let i = 0; i < 9; i++) {
      sets.push(makeSet({ workoutId: `w${i}`, date: DATES[i], exerciseName: "OHP", setNumber: 1, load: 100 }));
      sets.push(makeSet({ workoutId: `w${i}`, date: DATES[i], exerciseName: "OHP", setNumber: 2, load: 100 }));
    }
    // Insert the bad workout in the middle, chronologically.
    sets.splice(10, 0, makeSet({ workoutId: "wbad", date: "2026-01-05T11:00:00.000Z", exerciseName: "OHP", setNumber: 1, load: 1000 }));
    sets.splice(11, 0, makeSet({ workoutId: "wbad", date: "2026-01-05T11:00:00.000Z", exerciseName: "OHP", setNumber: 2, load: 1000 }));

    const flags = detectAnomalies(sets);
    const bad = flags.filter((f) => f.workoutId === "wbad");
    expect(bad).toHaveLength(2);
    for (const f of bad) {
      expect(f.rule).toBe("nearby-sessions");
      expect(f.direction).toBe("high");
      expect(f.suggestion).toEqual({ load: 100, reason: "extra-digit" });
    }
  });

  it("flags only the mistyped side of a per-side exercise", () => {
    const sets: LoggedSet[] = [];
    for (let i = 0; i < 4; i++) {
      sets.push(makeSet({ workoutId: `w${i}`, date: DATES[i], exerciseName: "DB Row", reps: 8, load: 20, side: "L" }));
      sets.push(makeSet({ workoutId: `w${i}`, date: DATES[i], exerciseName: "DB Row", reps: 8, load: 20, side: "R" }));
    }
    sets.push(makeSet({ workoutId: "w4", date: DATES[4], exerciseName: "DB Row", reps: 8, load: 200, side: "L" }));
    sets.push(makeSet({ workoutId: "w4", date: DATES[4], exerciseName: "DB Row", reps: 8, load: 20, side: "R" }));

    const flags = detectAnomalies(sets);
    expect(flags).toHaveLength(1);
    expect(flags[0]).toMatchObject({ workoutId: "w4", load: 200, direction: "high" });
    expect(flags[0].suggestion).toEqual({ load: 20, reason: "extra-digit" });
  });

  it("flags timed sets by comparing load alone, ignoring duration", () => {
    const sets: LoggedSet[] = [];
    for (let i = 0; i < 5; i++) {
      sets.push(
        makeSet({
          workoutId: `w${i}`,
          date: DATES[i],
          exerciseName: "Farmer Carry",
          reps: 1,
          load: 40,
          durationSeconds: 30 + i * 5,
        }),
      );
    }
    sets.push(
      makeSet({ workoutId: "w5", date: DATES[5], exerciseName: "Farmer Carry", reps: 1, load: 4, durationSeconds: 35 }),
    );

    const flags = detectAnomalies(sets);
    expect(flags).toHaveLength(1);
    expect(flags[0]).toMatchObject({ workoutId: "w5", load: 4, rule: "nearby-sessions", direction: "low" });
    expect(flags[0].baseline).toBeCloseTo(40, 1);
    expect(flags[0].suggestion).toEqual({ load: 40, reason: "missing-digit" });
  });

  it("never flags a warm-up, and excludes it from the baseline", () => {
    const sets: LoggedSet[] = [];
    for (let i = 0; i < 3; i++) {
      sets.push(makeSet({ workoutId: `w${i}`, date: DATES[i], exerciseName: "Bench Press", load: 100 }));
      sets.push(
        makeSet({ workoutId: `w${i}`, date: DATES[i], exerciseName: "Bench Press", load: 9999, warmup: true }),
      );
    }
    sets.push(makeSet({ workoutId: "w3", date: DATES[3], exerciseName: "Bench Press", load: 100 }));

    const flags = detectAnomalies(sets);
    // If the 9999 warm-ups leaked into the baseline, the plain 100s would
    // look anomalously low; they must not.
    expect(flags).toHaveLength(0);
  });

  it("never flags a zero-load (bodyweight) set, and excludes it from the baseline", () => {
    const sets: LoggedSet[] = [];
    for (let i = 0; i < 3; i++) {
      sets.push(makeSet({ workoutId: `w${i}`, date: DATES[i], exerciseName: "Pull-up", reps: 8, load: 100 }));
      sets.push(makeSet({ workoutId: `w${i}`, date: DATES[i], exerciseName: "Pull-up", reps: 8, load: 0 }));
    }
    sets.push(makeSet({ workoutId: "w3", date: DATES[3], exerciseName: "Pull-up", reps: 8, load: 100 }));

    const flags = detectAnomalies(sets);
    // If the zero-load sets leaked into the baseline, the plain 100s would
    // look anomalously high; they must not.
    expect(flags).toHaveLength(0);
  });

  it("does not flag a set that has already been corrected or confirmed", () => {
    const sets: LoggedSet[] = [];
    for (let i = 0; i < 9; i++) {
      sets.push(makeSet({ workoutId: `w${i}`, date: DATES[i], exerciseName: "Bench Press", load: 100 }));
    }
    sets.push(
      makeSet({ workoutId: "w-corrected", date: DATES[9], exerciseName: "Bench Press", load: 1000, correctedAt: "2026-01-20T00:00:00.000Z" }),
    );
    sets.push(
      makeSet({ workoutId: "w-confirmed", date: DATES[10], exerciseName: "Bench Press", load: 1000, confirmedAt: "2026-01-21T00:00:00.000Z" }),
    );
    sets.push(makeSet({ workoutId: "w-uncorrected", date: DATES[11], exerciseName: "Bench Press", load: 1000 }));

    const flags = detectAnomalies(sets);
    expect(flags.map((f) => f.workoutId)).toEqual(["w-uncorrected"]);
  });
});

describe("detectAnomalies — Rule B (within one workout)", () => {
  it("does not flag a heavy single that follows high-rep sets", () => {
    const sets: LoggedSet[] = [
      makeSet({ workoutId: "w1", date: DATES[0], exerciseName: "Bench Press", setNumber: 1, reps: 10, load: 80 }),
      makeSet({ workoutId: "w1", date: DATES[0], exerciseName: "Bench Press", setNumber: 2, reps: 10, load: 80 }),
      makeSet({ workoutId: "w1", date: DATES[0], exerciseName: "Bench Press", setNumber: 3, reps: 1, load: 100 }),
    ];

    expect(detectAnomalies(sets)).toHaveLength(0);
  });

  it("flags a set at 3x the other sets in the same workout", () => {
    const sets: LoggedSet[] = [
      makeSet({ workoutId: "w1", date: DATES[0], exerciseName: "Curl", setNumber: 1, load: 100 }),
      makeSet({ workoutId: "w1", date: DATES[0], exerciseName: "Curl", setNumber: 2, load: 100 }),
      makeSet({ workoutId: "w1", date: DATES[0], exerciseName: "Curl", setNumber: 3, load: 100 }),
      makeSet({ workoutId: "w1", date: DATES[0], exerciseName: "Curl", setNumber: 4, load: 300 }),
    ];

    const flags = detectAnomalies(sets);
    expect(flags).toHaveLength(1);
    expect(flags[0]).toMatchObject({ setNumber: 4, rule: "same-workout", direction: "high" });
    // 300 isn't a plausible extra-digit, missing-digit, or lb/kg slip of 100.
    expect(flags[0].suggestion).toBeNull();
  });

  it("does not flag with only one other set in the workout, even at an extreme ratio", () => {
    const sets: LoggedSet[] = [
      makeSet({ workoutId: "w1", date: DATES[0], exerciseName: "Lateral Raise", setNumber: 1, load: 100 }),
      makeSet({ workoutId: "w1", date: DATES[0], exerciseName: "Lateral Raise", setNumber: 2, load: 1000 }),
    ];

    expect(detectAnomalies(sets)).toHaveLength(0);
  });
});

describe("detectAnomalies — insufficient history", () => {
  it("does not flag an exercise logged only once", () => {
    const sets: LoggedSet[] = [makeSet({ workoutId: "w1", date: DATES[0], exerciseName: "Zercher Squat", load: 1000 })];

    expect(detectAnomalies(sets)).toHaveLength(0);
  });
});

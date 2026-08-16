import { describe, expect, it } from "vitest";
import {
  cappedRestSeconds,
  cappedWarmupSets,
  leadReps,
  rampStep,
  warmupRamp,
} from "@/lib/workout/warmup";

describe("warmupRamp — reps ladder", () => {
  it("starts at the working reps and drops by one", () => {
    // The brief: main 5 reps → w1 5, w2 4, w3 3.
    expect(warmupRamp(5, 100, 3).map((s) => s.reps)).toEqual([5, 4, 3]);
  });

  it("never falls below a single rep on a long ramp", () => {
    expect(warmupRamp(3, 100, 5).map((s) => s.reps)).toEqual([3, 2, 1, 1, 1]);
  });

  it("still ladders reps for a bodyweight lift with no load", () => {
    const ramp = warmupRamp(8, null, 3);
    expect(ramp.map((s) => s.reps)).toEqual([8, 7, 6]);
    expect(ramp.every((s) => s.load === null)).toBe(true);
  });
});

describe("warmupRamp — loads", () => {
  it("ramps a heavy deadlift in 15kg steps", () => {
    // 122.5kg working, 3 warm-ups: the span justifies the largest step.
    expect(warmupRamp(5, 122.5, 3).map((s) => s.load)).toEqual([77.5, 92.5, 107.5]);
  });

  it("uses a smaller step when the working weight is closer to the floor", () => {
    // 77.5kg bench: 15kg steps would start at 32.5, well under the floor.
    const loads = warmupRamp(5, 77.5, 3).map((s) => s.load);
    expect(loads).toEqual([50, 57.5, 67.5]);
  });

  it("never starts below the floor", () => {
    for (const main of [60, 77.5, 100, 122.5, 150]) {
      const first = warmupRamp(5, main, 3)[0].load as number;
      expect(first, `main ${main}kg started at ${first}kg`).toBeGreaterThanOrEqual(50);
    }
  });

  it("always stays under the working weight", () => {
    for (const main of [55, 60, 77.5, 122.5]) {
      for (const load of warmupRamp(5, main, 3).map((s) => s.load as number)) {
        expect(load, `warm-up ${load}kg vs main ${main}kg`).toBeLessThan(main);
      }
    }
  });

  it("ascends", () => {
    const loads = warmupRamp(5, 122.5, 4).map((s) => s.load as number);
    for (let i = 1; i < loads.length; i++) expect(loads[i]).toBeGreaterThan(loads[i - 1]);
  });

  it("ramps from the bar when the working weight is at or under the floor", () => {
    // A 45kg working set can't warm up at 50 — that would be heavier than the
    // set it is preparing for.
    const loads = warmupRamp(5, 45, 2).map((s) => s.load as number);
    expect(Math.max(...loads)).toBeLessThan(45);
    expect(Math.min(...loads)).toBeGreaterThanOrEqual(20);
  });

  it("lands on loadable half-kilo increments", () => {
    for (const s of warmupRamp(5, 103.75, 3)) {
      expect((s.load as number) * 2 % 1).toBe(0);
    }
  });

  it("is empty when no warm-up is prescribed", () => {
    expect(warmupRamp(5, 100, 0)).toEqual([]);
    expect(warmupRamp(5, 100, -1)).toEqual([]);
  });
});

describe("rampStep", () => {
  it("picks the step closest to an even span", () => {
    expect(rampStep(122.5, 3, 50)).toBe(15); // span 72.5 / 3 ≈ 24 → largest
    expect(rampStep(77.5, 3, 50)).toBe(10);  // span 27.5 / 3 ≈ 9
    expect(rampStep(60, 2, 50)).toBe(5);     // span 10 / 2 = 5
  });

  it("falls back to the smallest step when there is no span", () => {
    expect(rampStep(50, 3, 50)).toBe(5);
    expect(rampStep(40, 3, 50)).toBe(5);
  });
});

describe("cappedWarmupSets", () => {
  it("never exceeds the working sets", () => {
    expect(cappedWarmupSets(4, 3)).toBe(3);
    expect(cappedWarmupSets(2, 3)).toBe(2);
    expect(cappedWarmupSets(3, 3)).toBe(3);
  });

  it("treats a missing count as none", () => {
    expect(cappedWarmupSets(null, 3)).toBe(0);
    expect(cappedWarmupSets(undefined, 3)).toBe(0);
    expect(cappedWarmupSets(-2, 3)).toBe(0);
  });
});

describe("cappedRestSeconds", () => {
  it("caps main-lift rest at three minutes", () => {
    expect(cappedRestSeconds(300)).toBe(180);
    expect(cappedRestSeconds(240)).toBe(180);
  });

  it("leaves shorter rests alone", () => {
    expect(cappedRestSeconds(90)).toBe(90);
    expect(cappedRestSeconds(180)).toBe(180);
  });

  it("passes through an unset rest rather than inventing one", () => {
    expect(cappedRestSeconds(null)).toBeNull();
    expect(cappedRestSeconds(undefined)).toBeNull();
  });
});

describe("leadReps", () => {
  it("reads the first number of a prescription", () => {
    expect(leadReps("5")).toBe(5);
    expect(leadReps("8-10")).toBe(8);
    expect(leadReps("10 each side")).toBe(10);
  });

  it("is null when there is no rep count to ladder from", () => {
    expect(leadReps("AMRAP")).toBeNull();
    expect(leadReps("")).toBeNull();
  });
});

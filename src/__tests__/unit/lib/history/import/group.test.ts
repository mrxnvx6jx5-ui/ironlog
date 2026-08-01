import { describe, expect, it } from "vitest";
import {
  groupIntoWorkouts,
  mappingKey,
  repRange,
  summarise,
} from "@/lib/history/import/group";
import type { ParsedSet } from "@/lib/history/import/types";

function set(partial: Partial<ParsedSet> & { exerciseName: string; date: string }): ParsedSet {
  return { rowNumber: 1, reps: 5, weight: 100, ...partial };
}

const SETS: ParsedSet[] = [
  set({ exerciseName: "Back Squat", date: "2026-03-14", reps: 5, weight: 100 }),
  set({ exerciseName: "Back Squat", date: "2026-03-14", reps: 3, weight: 110 }),
  set({ exerciseName: "BB Bench", date: "2026-03-14", reps: 8, weight: 80 }),
  set({ exerciseName: "Back Squat", date: "2026-03-12", reps: 5, weight: 95 }),
];

const MAPPING = { "back squat": "lib-squat", "bb bench": "lib-bench" };

describe("mappingKey", () => {
  it("lowercases and trims so lookups can't drift", () => {
    expect(mappingKey("  Back Squat ")).toBe("back squat");
  });
});

describe("groupIntoWorkouts", () => {
  it("groups by date, oldest first", () => {
    const { workouts } = groupIntoWorkouts(SETS, MAPPING, "kg");
    expect(workouts.map((w) => w.date)).toEqual(["2026-03-12", "2026-03-14"]);
  });

  it("collapses repeated exercises within a date into one entry, preserving set order", () => {
    const { workouts } = groupIntoWorkouts(SETS, MAPPING, "kg");
    const march14 = workouts[1];
    expect(march14.exercises).toHaveLength(2);
    expect(march14.exercises[0].libraryExerciseId).toBe("lib-squat");
    expect(march14.exercises[0].sets).toEqual([
      { reps: 5, load: 100 },
      { reps: 3, load: 110 },
    ]);
  });

  it("keeps exercises in first-seen order within a workout", () => {
    const { workouts } = groupIntoWorkouts(SETS, MAPPING, "kg");
    expect(workouts[1].exercises.map((e) => e.sourceName)).toEqual(["Back Squat", "BB Bench"]);
  });

  it("converts pounds to kg", () => {
    const { workouts } = groupIntoWorkouts(
      [set({ exerciseName: "Back Squat", date: "2026-03-12", reps: 5, weight: 225 })],
      MAPPING,
      "lb",
    );
    expect(workouts[0].exercises[0].sets[0].load).toBeCloseTo(102.1, 5);
  });

  it("counts out unmapped exercises instead of dropping them silently", () => {
    const withUnmapped = [
      ...SETS,
      set({ exerciseName: "Sled Push", date: "2026-03-14", reps: 10, weight: 60 }),
      set({ exerciseName: "Sled Push", date: "2026-03-14", reps: 10, weight: 60 }),
    ];
    const result = groupIntoWorkouts(withUnmapped, { ...MAPPING, "sled push": null }, "kg");
    expect(result.skippedSets).toBe(2);
    expect(result.skippedNames).toEqual(["Sled Push"]);
    expect(result.workouts[1].exercises).toHaveLength(2);
  });

  it("treats a name missing from the mapping entirely as skipped", () => {
    const result = groupIntoWorkouts(SETS, { "back squat": "lib-squat" }, "kg");
    expect(result.skippedSets).toBe(1);
    expect(result.skippedNames).toEqual(["BB Bench"]);
  });

  it("returns nothing for an empty set list", () => {
    expect(groupIntoWorkouts([], MAPPING, "kg")).toEqual({
      workouts: [],
      skippedSets: 0,
      skippedNames: [],
    });
  });
});

describe("summarise", () => {
  it("counts workouts, exercises, sets, and the date range", () => {
    const { workouts } = groupIntoWorkouts(SETS, MAPPING, "kg");
    expect(summarise(workouts)).toEqual({
      workouts: 2,
      exercises: 3,
      sets: 4,
      firstDate: "2026-03-12",
      lastDate: "2026-03-14",
    });
  });

  it("reports null dates when there is nothing to import", () => {
    expect(summarise([])).toEqual({
      workouts: 0,
      exercises: 0,
      sets: 0,
      firstDate: null,
      lastDate: null,
    });
  });
});

describe("repRange", () => {
  it("returns a single number when every set matches", () => {
    expect(repRange([{ reps: 5, load: 100 }, { reps: 5, load: 105 }])).toBe("5");
  });

  it("returns a range when they differ", () => {
    expect(repRange([{ reps: 5, load: 100 }, { reps: 10, load: 60 }])).toBe("5-10");
  });

  it("handles an empty set list", () => {
    expect(repRange([])).toBe("0");
  });
});

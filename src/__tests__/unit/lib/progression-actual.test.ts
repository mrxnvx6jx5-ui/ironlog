import { describe, expect, it } from "vitest";
import {
  actualTopSetsByExercise,
  compareToActual,
  trackingVerdict,
  type ActualSetRow,
} from "@/lib/programs/progression-actual";
import type { WeekPlanEntry } from "@/lib/programs/weekly-plan";

const LADDER: WeekPlanEntry[] = [
  { week: 1, load: 122.5, note: "3x5 @122.5kg" },
  { week: 2, load: 127.5, note: "3x5 @127.5kg" },
  { week: 3, load: 130, note: "4x4 @130kg" },
];

describe("actualTopSetsByExercise", () => {
  it("keeps the heaviest set per exercise per week", () => {
    const rows: ActualSetRow[] = [
      { week: 1, exerciseName: "Deadlift", load: 100, reps: 5 },
      { week: 1, exerciseName: "Deadlift", load: 122.5, reps: 5 },
      { week: 1, exerciseName: "Deadlift", load: 110, reps: 5 },
      { week: 2, exerciseName: "Deadlift", load: 125, reps: 3 },
      { week: 1, exerciseName: "Squat", load: 90, reps: 5 },
    ];
    const byExercise = actualTopSetsByExercise(rows);
    expect(byExercise.get("Deadlift")?.get(1)).toEqual({ topLoad: 122.5, topReps: 5 });
    expect(byExercise.get("Deadlift")?.get(2)).toEqual({ topLoad: 125, topReps: 3 });
    expect(byExercise.get("Squat")?.get(1)).toEqual({ topLoad: 90, topReps: 5 });
  });

  it("prefers more reps on a tied load", () => {
    const rows: ActualSetRow[] = [
      { week: 1, exerciseName: "Bench", load: 80, reps: 3 },
      { week: 1, exerciseName: "Bench", load: 80, reps: 5 },
    ];
    expect(actualTopSetsByExercise(rows).get("Bench")?.get(1)).toEqual({ topLoad: 80, topReps: 5 });
  });

  it("ignores a week-less, nameless, or zero-load row", () => {
    const rows: ActualSetRow[] = [
      { week: null, exerciseName: "Bench", load: 80, reps: 5 },
      { week: 1, exerciseName: "", load: 80, reps: 5 },
      { week: 1, exerciseName: "Bench", load: 0, reps: 5 },
    ];
    expect(actualTopSetsByExercise(rows).size).toBe(0);
  });
});

describe("compareToActual", () => {
  it("merges actual points onto every planned week, null where nothing was logged", () => {
    const actual = actualTopSetsByExercise([
      { week: 1, exerciseName: "Deadlift", load: 125, reps: 5 },
    ]);
    const merged = compareToActual(LADDER, actual.get("Deadlift"));
    expect(merged).toEqual([
      { week: 1, plannedLoad: 122.5, plannedNote: "3x5 @122.5kg", actualLoad: 125, actualReps: 5 },
      { week: 2, plannedLoad: 127.5, plannedNote: "3x5 @127.5kg", actualLoad: null, actualReps: null },
      { week: 3, plannedLoad: 130, plannedNote: "4x4 @130kg", actualLoad: null, actualReps: null },
    ]);
  });

  it("degrades to all-null actuals when nothing was ever logged for the lift", () => {
    const merged = compareToActual(LADDER, undefined);
    expect(merged.every((w) => w.actualLoad === null)).toBe(true);
  });
});

describe("trackingVerdict", () => {
  it("reads 'on-plan' from the last week both sides have a number for", () => {
    const weeks = compareToActual(LADDER, actualTopSetsByExercise([
      { week: 1, exerciseName: "Deadlift", load: 122.5, reps: 5 },
      { week: 2, exerciseName: "Deadlift", load: 128, reps: 5 }, // within 2.5% of 127.5
    ]).get("Deadlift"));
    expect(trackingVerdict(weeks)).toBe("on-plan");
  });

  it("reads 'ahead' when the latest compared week beat the plan by more than 2.5%", () => {
    const weeks = compareToActual(LADDER, actualTopSetsByExercise([
      { week: 1, exerciseName: "Deadlift", load: 130, reps: 5 }, // 122.5 planned
    ]).get("Deadlift"));
    expect(trackingVerdict(weeks)).toBe("ahead");
  });

  it("reads 'behind' when the latest compared week fell short by more than 2.5%", () => {
    const weeks = compareToActual(LADDER, actualTopSetsByExercise([
      { week: 1, exerciseName: "Deadlift", load: 110, reps: 5 }, // 122.5 planned
    ]).get("Deadlift"));
    expect(trackingVerdict(weeks)).toBe("behind");
  });

  it("reads 'no-data' when no week has both a plan and an actual", () => {
    expect(trackingVerdict(compareToActual(LADDER, undefined))).toBe("no-data");
  });

  it("judges the LATEST compared week, not the first", () => {
    // Week 1 was behind, but week 2 caught up and is what the verdict reads.
    const weeks = compareToActual(LADDER, actualTopSetsByExercise([
      { week: 1, exerciseName: "Deadlift", load: 100, reps: 5 },
      { week: 2, exerciseName: "Deadlift", load: 127.5, reps: 5 },
    ]).get("Deadlift"));
    expect(trackingVerdict(weeks)).toBe("on-plan");
  });
});

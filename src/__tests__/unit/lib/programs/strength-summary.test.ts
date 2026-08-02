import { describe, expect, it } from "vitest";
import {
  buildStrengthSummary,
  joinedExerciseName,
  strengthSummaryLines,
  toHistoryWorkouts,
  type LoggedWorkoutRow,
} from "@/lib/programs/strength-summary";

const ROWS: LoggedWorkoutRow[] = [
  {
    id: "w1",
    date: "2026-07-20T10:00:00.000Z",
    sets: [
      { setNumber: 1, reps: 5, load: 100, rpe: 8, exercise: { name: "Back Squat" } },
      { setNumber: 2, reps: 3, load: 115, rpe: 9, exercise: { name: "Back Squat" } },
      { setNumber: 1, reps: 8, load: 60, rpe: 7, exercise: { name: "Barbell Bench Press" } },
    ],
  },
  {
    id: "w2",
    date: "2026-07-13T10:00:00.000Z",
    sets: [
      { setNumber: 1, reps: 5, load: 120, rpe: 9, exercise: { name: "Back Squat" } },
      { setNumber: 1, reps: 10, load: 0, rpe: null, exercise: { name: "Pull Up" } },
    ],
  },
];

describe("joinedExerciseName", () => {
  it("reads the object embed shape", () => {
    expect(joinedExerciseName({ name: "Back Squat" })).toBe("Back Squat");
  });

  it("reads the array embed shape PostgREST returns when the join isn't proven to-one", () => {
    expect(joinedExerciseName([{ name: "Back Squat" }])).toBe("Back Squat");
  });

  it("trims and rejects blank, missing and empty-array embeds", () => {
    expect(joinedExerciseName({ name: "  Back Squat  " })).toBe("Back Squat");
    expect(joinedExerciseName({ name: "   " })).toBeNull();
    expect(joinedExerciseName({ name: null })).toBeNull();
    expect(joinedExerciseName([])).toBeNull();
    expect(joinedExerciseName(null)).toBeNull();
  });
});

describe("toHistoryWorkouts", () => {
  it("handles the array embed shape end to end", () => {
    const arrayShaped: LoggedWorkoutRow[] = [
      {
        id: "w",
        date: "2026-07-20T10:00:00.000Z",
        sets: [{ setNumber: 1, reps: 5, load: 100, exercise: [{ name: "Back Squat" }] }],
      },
    ];
    expect(toHistoryWorkouts(arrayShaped)[0].sets[0].exerciseName).toBe("Back Squat");
  });

  it("adapts joined rows into history workouts", () => {
    const workouts = toHistoryWorkouts(ROWS);
    expect(workouts).toHaveLength(2);
    expect(workouts[0].sets[0]).toEqual({
      exerciseName: "Back Squat",
      setNumber: 1,
      reps: 5,
      load: 100,
      rpe: 8,
    });
  });

  it("keeps bodyweight sets, which are real sets at zero load", () => {
    const pullUp = toHistoryWorkouts(ROWS)[1].sets.find((s) => s.exerciseName === "Pull Up");
    expect(pullUp?.load).toBe(0);
  });

  it("drops sets with no exercise name or no reps rather than failing", () => {
    const messy: LoggedWorkoutRow[] = [
      {
        id: "w",
        date: "2026-07-20T10:00:00.000Z",
        sets: [
          { reps: 5, load: 100, exercise: null },
          { reps: 5, load: 100, exercise: { name: "   " } },
          { reps: null, load: 100, exercise: { name: "Back Squat" } },
          { reps: 5, load: 100, exercise: { name: "Back Squat" } },
        ],
      },
    ];
    expect(toHistoryWorkouts(messy)[0].sets).toHaveLength(1);
  });

  it("skips workouts with no usable sets and rows with no date", () => {
    expect(toHistoryWorkouts([{ id: "w", date: "2026-07-20", sets: [] }])).toEqual([]);
    expect(toHistoryWorkouts([{ id: "w", date: null, sets: null }])).toEqual([]);
  });

  it("tolerates null and undefined input", () => {
    expect(toHistoryWorkouts(null)).toEqual([]);
    expect(toHistoryWorkouts(undefined)).toEqual([]);
  });
});

describe("strengthSummaryLines", () => {
  it("emits one line per loaded exercise with best, estimated 1RM and last session", () => {
    const lines = strengthSummaryLines(toHistoryWorkouts(ROWS));
    const squat = lines.find((l) => l.startsWith("Back Squat"));
    expect(squat).toContain("best 120kg");
    expect(squat).toContain("est1RM");
    expect(squat).toContain("on 2026-07-20");
    expect(squat).toContain("3 sets logged");
  });

  it("orders by estimated 1RM so the heaviest lifts lead", () => {
    const lines = strengthSummaryLines(toHistoryWorkouts(ROWS));
    expect(lines[0].startsWith("Back Squat")).toBe(true);
  });

  it("omits exercises never logged with load — they have no PR to be near", () => {
    const lines = strengthSummaryLines(toHistoryWorkouts(ROWS));
    expect(lines.some((l) => l.startsWith("Pull Up"))).toBe(false);
  });

  it("respects the line limit", () => {
    expect(strengthSummaryLines(toHistoryWorkouts(ROWS), 1)).toHaveLength(1);
  });

  it("returns nothing for empty history", () => {
    expect(strengthSummaryLines([])).toEqual([]);
  });
});

describe("buildStrengthSummary", () => {
  it("returns lines when there is loaded history", () => {
    expect(buildStrengthSummary(ROWS)).not.toBeNull();
  });

  it("returns null rather than an empty array when there is nothing to report", () => {
    expect(buildStrengthSummary([])).toBeNull();
    expect(buildStrengthSummary(null)).toBeNull();
    // Bodyweight-only history carries no loads, so there is no strength picture.
    expect(
      buildStrengthSummary([
        {
          id: "w",
          date: "2026-07-20T10:00:00.000Z",
          sets: [{ reps: 10, load: 0, exercise: { name: "Pull Up" } }],
        },
      ]),
    ).toBeNull();
  });
});

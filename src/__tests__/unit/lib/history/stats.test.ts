import { describe, expect, it } from "vitest";
import {
  epley1RM,
  estimateRepMax,
  aggregateExercisePBs,
  exerciseTimeline,
  type HistoryWorkout,
} from "@/lib/history/stats";

describe("epley1RM", () => {
  it("returns the load for a single rep", () => {
    expect(epley1RM(100, 1)).toBeCloseTo(103.33, 1);
  });
  it("scales up with reps", () => {
    expect(epley1RM(100, 10)).toBeCloseTo(133.33, 1);
  });
  it("guards zero/negative inputs", () => {
    expect(epley1RM(0, 5)).toBe(0);
    expect(epley1RM(100, 0)).toBe(0);
  });
});

describe("estimateRepMax", () => {
  it("inverts Epley for a target rep count", () => {
    // e1RM of 110 → weight for 3 reps ≈ 110 / 1.1 = 100
    expect(estimateRepMax(110, 3)).toBeCloseTo(100, 5);
  });
  it("guards zero inputs", () => {
    expect(estimateRepMax(0, 3)).toBe(0);
    expect(estimateRepMax(100, 0)).toBe(0);
  });
});

const workouts: HistoryWorkout[] = [
  {
    id: "w1", date: "2026-01-01T10:00:00.000Z", notes: null, sessionName: "Push", feedback: null,
    sets: [
      { exerciseName: "Bench Press", setNumber: 1, reps: 5, load: 80, rpe: null },
      { exerciseName: "Bench Press", setNumber: 2, reps: 5, load: 90, rpe: null },
    ],
  },
  {
    id: "w2", date: "2026-01-08T10:00:00.000Z", notes: null, sessionName: "Push", feedback: null,
    sets: [
      { exerciseName: "Bench Press", setNumber: 1, reps: 3, load: 100, rpe: 8 },
      { exerciseName: "Squat", setNumber: 1, reps: 5, load: 120, rpe: null },
    ],
  },
];

describe("aggregateExercisePBs", () => {
  it("computes heaviest, 1RM, 3RM and last-session % of PB per exercise", () => {
    const pbs = aggregateExercisePBs(workouts);
    const bench = pbs.find((p) => p.name === "Bench Press")!;
    expect(bench.heaviestLoad).toBe(100); // max load across both sessions
    expect(bench.totalSets).toBe(3);
    expect(bench.best1RM).toBeCloseTo(110, 0); // 100 × (1 + 3/30)
    expect(bench.best3RM).toBeCloseTo(100, 0); // 110 / 1.1
    expect(bench.lastDate).toBe("2026-01-08T10:00:00.000Z");
    expect(bench.lastHeaviest).toBe(100);
    expect(bench.lastPercentOfPB).toBe(100); // last heaviest (100) == all-time heaviest
  });

  it("sorts exercises by heaviest load desc", () => {
    const pbs = aggregateExercisePBs(workouts);
    expect(pbs[0].name).toBe("Squat"); // 120 > 100
  });

  it("returns an empty array when there are no workouts", () => {
    expect(aggregateExercisePBs([])).toEqual([]);
  });

  it("excludes warm-up sets from totalSets, heaviestLoad and best1RM", () => {
    const withWarmup: HistoryWorkout[] = [
      {
        id: "w3", date: "2026-02-01T10:00:00.000Z", notes: null, sessionName: null, feedback: null,
        sets: [
          { exerciseName: "Deadlift", setNumber: 1, reps: 5, load: 200, rpe: null, warmup: true },
          { exerciseName: "Deadlift", setNumber: 2, reps: 5, load: 120, rpe: null, warmup: false },
        ],
      },
    ];
    const deadlift = aggregateExercisePBs(withWarmup).find((p) => p.name === "Deadlift")!;
    expect(deadlift.totalSets).toBe(1);
    expect(deadlift.heaviestLoad).toBe(120); // the 200 warm-up doesn't count as the PB
  });
});

describe("exerciseTimeline", () => {
  it("returns one oldest→newest point per day for the exercise", () => {
    const t = exerciseTimeline(workouts, "Bench Press");
    expect(t).toHaveLength(2);
    expect(t[0].date < t[1].date).toBe(true);
    expect(t[0].heaviestLoad).toBe(90); // first session top set
    expect(t[1].heaviestLoad).toBe(100);
  });

  it("ignores unrelated exercises and returns [] for unknown names", () => {
    expect(exerciseTimeline(workouts, "Deadlift")).toEqual([]);
  });

  it("excludes a warm-up set from the day's heaviest/1RM and from `sets`", () => {
    const withWarmup: HistoryWorkout[] = [
      {
        id: "w3", date: "2026-02-01T10:00:00.000Z", notes: null, sessionName: null, feedback: null,
        sets: [
          { exerciseName: "Deadlift", setNumber: 1, reps: 5, load: 200, rpe: null, warmup: true },
          { exerciseName: "Deadlift", setNumber: 2, reps: 5, load: 120, rpe: null, warmup: false },
        ],
      },
    ];
    const t = exerciseTimeline(withWarmup, "Deadlift");
    expect(t).toHaveLength(1);
    expect(t[0].heaviestLoad).toBe(120); // the 200 warm-up is excluded, not counted as heavier
    expect(t[0].sets).toHaveLength(1);
  });
});

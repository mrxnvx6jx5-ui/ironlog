import { describe, expect, it } from "vitest";
import { toLoggedSets, flagsBySetId, workoutIdForSet } from "@/lib/history/flags";
import type { HistoryWorkout } from "@/lib/history/stats";

const DATES = Array.from({ length: 11 }, (_, i) => `2026-01-${String(i + 1).padStart(2, "0")}T10:00:00.000Z`);

function workout(over: Partial<HistoryWorkout> & { id: string; date: string }): HistoryWorkout {
  return { notes: null, sessionName: null, feedback: null, sets: [], ...over };
}

describe("toLoggedSets", () => {
  it("drops a set with no id — it can't be identified to flag or correct", () => {
    const workouts = [
      workout({
        id: "w1",
        date: DATES[0],
        sets: [{ exerciseName: "Squat", setNumber: 1, reps: 5, load: 100, rpe: null }],
      }),
    ];
    expect(toLoggedSets(workouts)).toHaveLength(0);
  });

  it("carries the parent workout's id and date onto each set", () => {
    const workouts = [
      workout({
        id: "w1",
        date: DATES[0],
        sets: [{ id: "s1", exerciseName: "Squat", setNumber: 1, reps: 5, load: 100, rpe: null }],
      }),
    ];
    const [s] = toLoggedSets(workouts);
    expect(s.workoutId).toBe("w1");
    expect(s.date).toBe(DATES[0]);
    expect(s.side).toBeNull();
  });

  it("treats a non-null originalLoad as corrected, and loadConfirmedAt as confirmed", () => {
    const workouts = [
      workout({
        id: "w1",
        date: DATES[0],
        sets: [
          { id: "s1", exerciseName: "Squat", setNumber: 1, reps: 5, load: 100, rpe: null, originalLoad: 1000 },
          { id: "s2", exerciseName: "Squat", setNumber: 2, reps: 5, load: 100, rpe: null, loadConfirmedAt: "2026-01-01T00:00:00.000Z" },
          { id: "s3", exerciseName: "Squat", setNumber: 3, reps: 5, load: 100, rpe: null },
        ],
      }),
    ];
    const [s1, s2, s3] = toLoggedSets(workouts);
    expect(s1.correctedAt).toBeTruthy();
    expect(s1.confirmedAt).toBeNull();
    expect(s2.correctedAt).toBeNull();
    expect(s2.confirmedAt).toBe("2026-01-01T00:00:00.000Z");
    expect(s3.correctedAt).toBeNull();
    expect(s3.confirmedAt).toBeNull();
  });
});

describe("flagsBySetId", () => {
  it("keys every flagged set by its id", () => {
    const workouts: HistoryWorkout[] = DATES.map((date, i) =>
      workout({
        id: `w${i}`,
        date,
        sets: [{ id: `s${i}`, exerciseName: "Bench Press", setNumber: 1, reps: 5, load: i === 5 ? 1000 : 100, rpe: null }],
      }),
    );
    const flags = flagsBySetId(workouts);
    expect(flags.size).toBe(1);
    expect(flags.has("s5")).toBe(true);
    expect(flags.get("s5")?.suggestion).toEqual({ load: 100, reason: "extra-digit" });
  });

  it("is empty when nothing is flagged", () => {
    const workouts: HistoryWorkout[] = [
      workout({ id: "w1", date: DATES[0], sets: [{ id: "s1", exerciseName: "Squat", setNumber: 1, reps: 5, load: 100, rpe: null }] }),
    ];
    expect(flagsBySetId(workouts).size).toBe(0);
  });
});

describe("workoutIdForSet", () => {
  const workouts: HistoryWorkout[] = [
    workout({ id: "w1", date: DATES[0], sets: [{ id: "s1", exerciseName: "Squat", setNumber: 1, reps: 5, load: 100, rpe: null }] }),
    workout({ id: "w2", date: DATES[1], sets: [{ id: "s2", exerciseName: "Squat", setNumber: 1, reps: 5, load: 100, rpe: null }] }),
  ];

  it("finds the workout a set belongs to", () => {
    expect(workoutIdForSet(workouts, "s2")).toBe("w2");
  });

  it("returns null for a set id not present anywhere", () => {
    expect(workoutIdForSet(workouts, "nope")).toBeNull();
  });
});

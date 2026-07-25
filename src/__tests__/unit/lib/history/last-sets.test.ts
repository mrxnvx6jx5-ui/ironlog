import { describe, expect, it } from "vitest";
import { latestSetsByExercise, type SetLogRow } from "@/lib/history/last-sets";

const row = (o: Partial<SetLogRow> & { exerciseId: string; workoutLogId: string; date: string; setNumber: number }): SetLogRow => ({
  reps: 8, load: 50, ...o,
});

describe("latestSetsByExercise", () => {
  it("keeps only the most recent workout's sets per exercise", () => {
    const rows: SetLogRow[] = [
      // Older workout for ex A
      row({ exerciseId: "A", workoutLogId: "w1", date: "2026-07-01", setNumber: 1, reps: 5, load: 60 }),
      row({ exerciseId: "A", workoutLogId: "w1", date: "2026-07-01", setNumber: 2, reps: 5, load: 60 }),
      // Newer workout for ex A — should win
      row({ exerciseId: "A", workoutLogId: "w2", date: "2026-07-08", setNumber: 1, reps: 5, load: 65 }),
      row({ exerciseId: "A", workoutLogId: "w2", date: "2026-07-08", setNumber: 2, reps: 5, load: 65 }),
    ];
    const out = latestSetsByExercise(rows);
    expect(out.A).toEqual([
      { setNumber: 1, reps: 5, load: 65 },
      { setNumber: 2, reps: 5, load: 65 },
    ]);
  });

  it("handles multiple exercises independently", () => {
    const rows: SetLogRow[] = [
      row({ exerciseId: "A", workoutLogId: "w1", date: "2026-07-08", setNumber: 1, reps: 5, load: 65 }),
      row({ exerciseId: "B", workoutLogId: "w1", date: "2026-07-08", setNumber: 1, reps: 12, load: 0 }),
    ];
    const out = latestSetsByExercise(rows);
    expect(out.A).toEqual([{ setNumber: 1, reps: 5, load: 65 }]);
    expect(out.B).toEqual([{ setNumber: 1, reps: 12, load: 0 }]);
  });

  it("returns sets sorted by set number regardless of input order", () => {
    const rows: SetLogRow[] = [
      row({ exerciseId: "A", workoutLogId: "w1", date: "2026-07-08", setNumber: 3, reps: 5, load: 65 }),
      row({ exerciseId: "A", workoutLogId: "w1", date: "2026-07-08", setNumber: 1, reps: 5, load: 65 }),
      row({ exerciseId: "A", workoutLogId: "w1", date: "2026-07-08", setNumber: 2, reps: 5, load: 65 }),
    ];
    expect(latestSetsByExercise(rows).A.map((s) => s.setNumber)).toEqual([1, 2, 3]);
  });

  it("returns an empty object for no rows", () => {
    expect(latestSetsByExercise([])).toEqual({});
  });
});

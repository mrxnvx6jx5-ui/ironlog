// Pure grouping for the "prefill from last performance" feature: given every
// logged set for a session, keep only the most recent workout's working sets
// for each exercise. Unit tested — no IO.

export type SetLogRow = {
  exerciseId: string;
  setNumber: number;
  reps: number;
  load: number;
  workoutLogId: string;
  date: string; // ISO — lexicographically comparable
};

export type LastSet = { setNumber: number; reps: number; load: number };

/**
 * Reduce raw SetLog rows to, per exercise, the sets from that exercise's most
 * recently dated workout (sorted by set number). Rows for older workouts are
 * dropped; ties on date are broken by keeping whichever workoutLogId was seen
 * as the max first (stable for a single workout's sets, which share a date).
 */
export function latestSetsByExercise(rows: SetLogRow[]): Record<string, LastSet[]> {
  const latest = new Map<string, { date: string; workoutLogId: string }>();
  for (const r of rows) {
    const cur = latest.get(r.exerciseId);
    if (!cur || r.date > cur.date) {
      latest.set(r.exerciseId, { date: r.date, workoutLogId: r.workoutLogId });
    }
  }

  const out: Record<string, LastSet[]> = {};
  for (const r of rows) {
    const sel = latest.get(r.exerciseId);
    if (sel && r.workoutLogId === sel.workoutLogId) {
      (out[r.exerciseId] ??= []).push({ setNumber: r.setNumber, reps: r.reps, load: r.load });
    }
  }
  for (const k of Object.keys(out)) out[k].sort((a, b) => a.setNumber - b.setNumber);
  return out;
}

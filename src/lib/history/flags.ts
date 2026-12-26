// Bridges GET /api/history's shape into src/lib/history/anomalies.ts's input,
// and back into a lookup the screens can use. No IO — unit tested.

import { detectAnomalies, type FlaggedSet, type LoggedSet } from "@/lib/history/anomalies";
import type { HistoryWorkout } from "@/lib/history/stats";

/**
 * Every field anomalies.ts needs, read from each workout's sets plus the
 * workout's own id/date — the only two fields a HistorySet doesn't carry
 * itself. `side` isn't exposed by the API (anomalies.ts never reads it — see
 * its own header comment), so it's always passed as null here.
 *
 * `correctedAt` has no real timestamp to carry (the API deliberately doesn't
 * expose `loadCorrectedAt` — see docs/edit-history-weights.md Step 2 and
 * GET /api/history's own comment); anomalies.ts only checks it for
 * truthiness, so `originalLoad`'s presence stands in for it.
 */
export function toLoggedSets(workouts: HistoryWorkout[]): LoggedSet[] {
  const out: LoggedSet[] = [];
  for (const w of workouts) {
    for (const s of w.sets) {
      if (!s.id) continue; // a set with no id can't be identified to flag or correct
      out.push({
        id: s.id,
        workoutId: w.id,
        date: w.date,
        exerciseName: s.exerciseName,
        setNumber: s.setNumber,
        reps: s.reps,
        load: s.load,
        warmup: s.warmup ?? false,
        durationSeconds: s.durationSeconds ?? null,
        distanceMeters: s.distanceMeters ?? null,
        side: null,
        correctedAt: s.originalLoad != null ? "corrected" : null,
        confirmedAt: s.loadConfirmedAt ?? null,
      });
    }
  }
  return out;
}

/** Every flagged set in this history, keyed by SetLog id, for O(1) lookup
 *  while rendering a session list. */
export function flagsBySetId(workouts: HistoryWorkout[]): Map<string, FlaggedSet> {
  const flags = detectAnomalies(toLoggedSets(workouts));
  return new Map(flags.map((f) => [f.id, f]));
}

/** The WorkoutLog id the given SetLog id belongs to, or null if it isn't
 *  anywhere in `workouts`. */
export function workoutIdForSet(workouts: HistoryWorkout[], setId: string): string | null {
  for (const w of workouts) {
    if (w.sets.some((s) => s.id === setId)) return w.id;
  }
  return null;
}

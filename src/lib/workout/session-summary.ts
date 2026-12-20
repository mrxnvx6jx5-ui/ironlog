/**
 * What actually happened in a logged session.
 *
 * The logger records sets and then moves on; nothing showed the athlete what
 * they had just done. This assembles it: the totals, each exercise against what
 * was prescribed, any lift that beat its previous best, and the feedback given.
 *
 * Pure so it can be tested without a database.
 *
 * Warm-ups ARE recorded, and are kept separate everywhere. Volume headlines the
 * working sets, because that is the training that happened; the ramp is shown
 * alongside so the athlete can see the whole session, and totalVolumeKg adds
 * the two for anyone who wants the literal weight moved.
 */

import { epley1RM, round1 } from "@/lib/history/stats";

export type SummarySetRow = {
  exerciseId: string;
  setNumber: number;
  reps: number;
  /** Seconds held, for a timed movement (reps is 1 there). */
  durationSeconds?: number | null;
  /** Metres covered, for a distance-based movement (reps is 1 there). */
  distanceMeters?: number | null;
  load: number;
  rpe: number | null;
  warmup?: boolean | null;
};

export type SummaryExerciseRow = {
  id: string;
  name: string;
  sets: number;
  reps: string;
  durationSeconds?: number | null;
  distanceMeters?: number | null;
  loadTarget: number | null;
  order: number | null;
};

export type SummaryFeedback = {
  energyLevel: number;
  sleepQuality: number;
  soreness: number;
  motivation: number;
  perceivedDifficulty: number;
  notes: string | null;
} | null;

export type ExerciseSummary = {
  exerciseId: string;
  name: string;
  programmed: { sets: number; reps: string; durationSeconds: number | null; distanceMeters: number | null; loadTarget: number | null };
  sets: Array<{ setNumber: number; reps: number; durationSeconds: number | null; distanceMeters: number | null; load: number; rpe: number | null }>;
  /** The ramp, in order. Empty where none was recorded. */
  warmupSets: Array<{ setNumber: number; reps: number; durationSeconds: number | null; distanceMeters: number | null; load: number }>;
  topLoad: number | null;
  /** Working-set volume — the training that happened. */
  volumeKg: number;
  /** Working plus warm-up, for the literal weight moved. */
  totalVolumeKg: number;
  estimated1RM: number | null;
  /** Beat every load previously logged for this exercise. */
  isPB: boolean;
  /** Best load logged before this session, for context on the PB. */
  previousBest: number | null;
};

export type SessionSummary = {
  totals: {
    exercises: number;
    sets: number;
    reps: number;
    volumeKg: number;
    totalVolumeKg: number;
    warmupSets: number;
    topLoad: number | null;
  };
  exercises: ExerciseSummary[];
  personalBests: string[];
  feedback: SummaryFeedback;
};

/**
 * Build the summary.
 *
 * `previousBests` maps exercise NAME to the heaviest load logged before this
 * session. Name rather than id because an exercise row is per-session — the
 * same lift in next week's session is a different row, and a PB that only
 * counted within one row would never fire.
 */
export function buildSessionSummary(
  exercises: SummaryExerciseRow[],
  sets: SummarySetRow[],
  previousBests: Map<string, number>,
  feedback: SummaryFeedback = null,
): SessionSummary {
  const byExercise = new Map<string, SummarySetRow[]>();
  for (const s of sets) {
    const list = byExercise.get(s.exerciseId);
    if (list) list.push(s);
    else byExercise.set(s.exerciseId, [s]);
  }

  const summaries: ExerciseSummary[] = exercises
    // Only what was actually trained. An exercise in the template with no sets
    // logged was skipped, and listing it here would read as a failure report
    // rather than a record of the session.
    .filter((ex) => (byExercise.get(ex.id) ?? []).length > 0)
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    .map((ex) => {
      const all = (byExercise.get(ex.id) ?? []).slice().sort((a, b) => a.setNumber - b.setNumber);
      const logged = all.filter((s) => !s.warmup);
      const warmups = all.filter((s) => s.warmup);
      const loads = logged.map((s) => s.load).filter((l) => l > 0);
      const topLoad = loads.length > 0 ? Math.max(...loads) : null;
      const volumeKg = Math.round(logged.reduce((a, s) => a + s.reps * s.load, 0));
      const warmupVolume = Math.round(warmups.reduce((a, s) => a + s.reps * s.load, 0));

      // Best single set by estimated 1RM, not by load — 5 × 100kg is a better
      // set than 1 × 105kg and should be what the number reflects.
      const best1RM = logged.reduce((best, s) => {
        if (s.load <= 0 || s.reps <= 0) return best;
        const e = epley1RM(s.load, s.reps);
        return e > best ? e : best;
      }, 0);

      const previousBest = previousBests.get(ex.name) ?? null;

      return {
        exerciseId: ex.id,
        name: ex.name,
        programmed: {
          sets: ex.sets, reps: ex.reps, durationSeconds: ex.durationSeconds ?? null,
          distanceMeters: ex.distanceMeters ?? null, loadTarget: ex.loadTarget,
        },
        sets: logged.map((s) => ({
          setNumber: s.setNumber, reps: s.reps, durationSeconds: s.durationSeconds ?? null,
          distanceMeters: s.distanceMeters ?? null, load: s.load, rpe: s.rpe,
        })),
        warmupSets: warmups.map((s) => ({
          setNumber: s.setNumber, reps: s.reps, durationSeconds: s.durationSeconds ?? null,
          distanceMeters: s.distanceMeters ?? null, load: s.load,
        })),
        topLoad,
        volumeKg,
        totalVolumeKg: volumeKg + warmupVolume,
        estimated1RM: best1RM > 0 ? round1(best1RM) : null,
        // A first-ever loaded session is not a PB — there is nothing to beat,
        // and calling it one would make the badge meaningless.
        isPB: topLoad !== null && previousBest !== null && topLoad > previousBest,
        previousBest,
      };
    });

  const allSets = summaries.flatMap((e) => e.sets);
  const topLoads = summaries.map((e) => e.topLoad).filter((l): l is number => l !== null);

  return {
    totals: {
      exercises: summaries.length,
      sets: allSets.length,
      reps: allSets.reduce((a, s) => a + s.reps, 0),
      // Sums the ROUNDED per-exercise figures so the header equals the cards
      // beneath it — truer arithmetic that disagreed with the page would be
      // worse than a kilo of rounding.
      volumeKg: summaries.reduce((a, e) => a + e.volumeKg, 0),
      totalVolumeKg: summaries.reduce((a, e) => a + e.totalVolumeKg, 0),
      warmupSets: summaries.reduce((a, e) => a + e.warmupSets.length, 0),
      topLoad: topLoads.length > 0 ? Math.max(...topLoads) : null,
    },
    exercises: summaries,
    personalBests: summaries.filter((e) => e.isPB).map((e) => e.name),
    feedback,
  };
}

/** How the session compared to what was written down, in working sets. */
export function completionRatio(summary: SessionSummary, exercises: SummaryExerciseRow[]): {
  done: number;
  programmed: number;
  pct: number | null;
} {
  const programmed = exercises.reduce((a, e) => a + Math.max(0, e.sets), 0);
  const done = summary.totals.sets;
  return { done, programmed, pct: programmed > 0 ? Math.round((done / programmed) * 100) : null };
}

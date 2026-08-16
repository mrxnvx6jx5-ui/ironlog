/**
 * What actually happened in a logged session.
 *
 * The logger records sets and then moves on; nothing showed the athlete what
 * they had just done. This assembles it: the totals, each exercise against what
 * was prescribed, any lift that beat its previous best, and the feedback given.
 *
 * Pure so it can be tested without a database. Volume is reps × load summed
 * over working sets — warm-ups are never recorded (the logger only writes
 * working sets), so nothing needs excluding here.
 */

import { epley1RM, round1 } from "@/lib/history/stats";

export type SummarySetRow = {
  exerciseId: string;
  setNumber: number;
  reps: number;
  load: number;
  rpe: number | null;
};

export type SummaryExerciseRow = {
  id: string;
  name: string;
  sets: number;
  reps: string;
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
  programmed: { sets: number; reps: string; loadTarget: number | null };
  sets: Array<{ setNumber: number; reps: number; load: number; rpe: number | null }>;
  topLoad: number | null;
  volumeKg: number;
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
      const logged = (byExercise.get(ex.id) ?? []).slice().sort((a, b) => a.setNumber - b.setNumber);
      const loads = logged.map((s) => s.load).filter((l) => l > 0);
      const topLoad = loads.length > 0 ? Math.max(...loads) : null;
      const volumeKg = Math.round(logged.reduce((a, s) => a + s.reps * s.load, 0));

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
        programmed: { sets: ex.sets, reps: ex.reps, loadTarget: ex.loadTarget },
        sets: logged.map((s) => ({ setNumber: s.setNumber, reps: s.reps, load: s.load, rpe: s.rpe })),
        topLoad,
        volumeKg,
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
      volumeKg: summaries.reduce((a, e) => a + e.volumeKg, 0),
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

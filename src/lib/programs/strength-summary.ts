/**
 * Condense logged workouts into a per-exercise strength picture for the
 * generation prompt.
 *
 * The AI Coach can only apply load-aware rules — "start from what they actually
 * lifted", "deload after near-PR work" — if it can see the athlete's bests. The
 * raw SetLog rows are far too verbose to paste into a prompt, so this reduces
 * them to one line per exercise.
 *
 * Everything here is null-tolerant on purpose: if the join comes back partial,
 * the summary degrades to fewer lines (or none) rather than failing generation.
 */

import { aggregateExercisePBs, round1, type HistoryWorkout } from "@/lib/history/stats";

/** The joined Exercise. PostgREST returns a many-to-one embed as an object,
 *  but returns an array when it can't prove the relationship is to-one — so
 *  accept both rather than silently producing no summary in production. */
export type JoinedExercise = { name?: string | null } | { name?: string | null }[] | null;

/** A SetLog row with its Exercise joined, as selected by the AI route. */
export type LoggedSetRow = {
  setNumber?: number | null;
  reps?: number | null;
  load?: number | null;
  rpe?: number | null;
  exercise?: JoinedExercise;
};

/** Read the exercise name out of either embed shape. */
export function joinedExerciseName(exercise: JoinedExercise): string | null {
  const row = Array.isArray(exercise) ? exercise[0] : exercise;
  const name = row?.name;
  return typeof name === "string" && name.trim() !== "" ? name.trim() : null;
}

/** A WorkoutLog row with its sets joined. */
export type LoggedWorkoutRow = {
  id?: string | null;
  date?: string | null;
  sets?: LoggedSetRow[] | null;
};

/**
 * Adapt Supabase rows into the shape the history analytics already understand,
 * dropping anything unusable (a set with no exercise name, no reps, or no load
 * tells us nothing about strength).
 */
export function toHistoryWorkouts(rows: LoggedWorkoutRow[] | null | undefined): HistoryWorkout[] {
  if (!rows) return [];

  const out: HistoryWorkout[] = [];
  for (const row of rows) {
    if (!row?.date) continue;

    const sets = (row.sets ?? [])
      .filter((s): s is LoggedSetRow => !!s)
      .map((s) => ({ set: s, name: joinedExerciseName(s.exercise ?? null) }))
      .filter(({ set, name }) => name !== null && typeof set.reps === "number" && set.reps > 0)
      .map(({ set, name }) => ({
        exerciseName: name as string,
        setNumber: set.setNumber ?? 1,
        reps: set.reps as number,
        // A bodyweight set is a real set at zero load, not missing data.
        load: typeof set.load === "number" ? set.load : 0,
        rpe: typeof set.rpe === "number" ? set.rpe : null,
      }));

    if (sets.length === 0) continue;

    out.push({
      id: row.id ?? row.date,
      date: row.date,
      notes: null,
      sessionName: null,
      feedback: null,
      sets,
    });
  }
  return out;
}

/**
 * One compact line per exercise, heaviest lifts first — the order that matters
 * for deciding where a block's intensity should sit.
 *
 * Loaded lifts only: an exercise never logged with load carries no PR to be
 * near, so it would spend prompt tokens saying nothing.
 */
export function strengthSummaryLines(workouts: HistoryWorkout[], limit = 25): string[] {
  return aggregateExercisePBs(workouts)
    .filter((pb) => pb.heaviestLoad > 0)
    .sort((a, b) => b.best1RM - a.best1RM || a.name.localeCompare(b.name))
    .slice(0, limit)
    .map((pb) => {
      const last = pb.lastDate ? pb.lastDate.slice(0, 10) : "unknown date";
      return (
        `${pb.name} | best ${round1(pb.heaviestLoad)}kg | est1RM ${round1(pb.best1RM)}kg | ` +
        `last ${round1(pb.lastHeaviest)}kg (${pb.lastPercentOfPB}% of best) on ${last} | ` +
        `${pb.totalSets} sets logged`
      );
    });
}

/**
 * Prompt-ready strength history, or null when there's nothing useful to say.
 * Null keeps the key out of the payload entirely rather than sending an empty
 * array the model has to interpret.
 */
export function buildStrengthSummary(
  rows: LoggedWorkoutRow[] | null | undefined,
  limit = 25,
): string[] | null {
  const lines = strengthSummaryLines(toHistoryWorkouts(rows), limit);
  return lines.length > 0 ? lines : null;
}

/**
 * The planned ladder (lib/programs/weekly-plan) against what was actually
 * logged, week by week — for the block-complete screen, which is the one
 * place in the app that asks "did training track the plan?" rather than
 * "what does the plan say" (weekly-plan.ts) or "what did the athlete do in
 * total" (program-summary.ts).
 *
 * Deliberately NOT folded into either of those: weekly-plan's own doc-comment
 * says it "never depends on WorkoutLog history", and program-summary answers
 * in totals, not per-week-per-lift. This sits on top of both rather than
 * reaching into either's contract.
 *
 * Pure throughout, matching its two inputs — the route does the joins and the
 * week-numbering, this does the merge.
 */

import type { WeekPlanEntry } from "@/lib/programs/weekly-plan";

/** One non-warmup set, already resolved to the exercise name it was logged against. */
export type ActualSetRow = {
  week: number | null;
  exerciseName: string;
  load: number;
  reps: number;
};

/** The heaviest working set logged for one exercise in one week. */
export type ActualWeekPoint = { topLoad: number | null; topReps: number | null };

/**
 * Index actual sets by exercise name, then by week — the shape
 * `weekByExercise` below merges against the planned ladder.
 *
 * "Top set" is the heaviest load logged that week, not the first or the
 * last — the same definition strengthHistory uses elsewhere, so a number
 * shown here means the same thing it would anywhere else in the app. A tie on
 * load keeps the one with more reps, since that is strictly the better set.
 */
export function actualTopSetsByExercise(
  rows: ActualSetRow[],
): Map<string, Map<number, ActualWeekPoint>> {
  const byExercise = new Map<string, Map<number, ActualWeekPoint>>();
  for (const row of rows) {
    if (row.week === null || !row.exerciseName || row.load <= 0) continue;
    let byWeek = byExercise.get(row.exerciseName);
    if (!byWeek) {
      byWeek = new Map();
      byExercise.set(row.exerciseName, byWeek);
    }
    const current = byWeek.get(row.week);
    if (!current || row.load > (current.topLoad ?? 0) ||
      (row.load === current.topLoad && row.reps > (current.topReps ?? 0))) {
      byWeek.set(row.week, { topLoad: row.load, topReps: row.reps });
    }
  }
  return byExercise;
}

/** One week of a lift's plan, with whatever was actually logged against it. */
export type ComparisonWeek = {
  week: number;
  plannedLoad: number | null;
  plannedNote: string;
  actualLoad: number | null;
  actualReps: number | null;
};

/** The planned ladder, with each week's actual top set merged alongside it. */
export function compareToActual(
  ladder: WeekPlanEntry[],
  actual: Map<number, ActualWeekPoint> | undefined,
): ComparisonWeek[] {
  return ladder.map((w) => {
    const point = actual?.get(w.week);
    return {
      week: w.week,
      plannedLoad: w.load,
      plannedNote: w.note,
      actualLoad: point?.topLoad ?? null,
      actualReps: point?.topReps ?? null,
    };
  });
}

export type TrackingVerdict = "ahead" | "on-plan" | "behind" | "no-data";

/**
 * How the block went for one lift, in one word — read off the LAST week both
 * sides have a number for, not the final planned week, so a lift still
 * mid-ladder (block not finished, or this week simply wasn't logged) is
 * judged on the latest real comparison rather than against a week with no
 * actual to compare.
 *
 * "On plan" is a band, not an exact match — ±2.5% is the same tolerance the
 * near-PR rule (program-designer SKILL.md §6) treats as "the same load", so
 * this reads the same looseness an athlete would expect from a coach rather
 * than flagging a 1kg microload as "behind".
 */
export function trackingVerdict(weeks: ComparisonWeek[]): TrackingVerdict {
  const compared = weeks.filter((w) => w.plannedLoad !== null && w.actualLoad !== null);
  if (compared.length === 0) return "no-data";
  const last = compared[compared.length - 1];
  const planned = last.plannedLoad as number;
  const actual = last.actualLoad as number;
  if (planned <= 0) return "no-data";
  const ratio = actual / planned;
  if (ratio > 1.025) return "ahead";
  if (ratio < 0.975) return "behind";
  return "on-plan";
}

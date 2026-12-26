// Pure text/number helpers for the edit sheet. No IO — unit tested.

import { estimateRepMax, round1 } from "@/lib/history/stats";
import type { Kind } from "@/lib/history/anomalies";

const FRACTION_WORDS: Record<number, string> = { 2: "half", 3: "a third", 4: "a quarter", 5: "a fifth", 10: "a tenth" };
/** Below this ratio (and above its reciprocal), a load is close enough to
 *  baseline that a "times"/"fraction of" comparison would round to 1 and say
 *  nothing useful — the plain "doesn't match" wording covers that band. */
const RATIO_WORTH_NAMING = 1.4;

/**
 * Plain-words reason a flagged load looks wrong, e.g. "1000 kg is about 10
 * times your usual weight for this exercise."
 *
 * `baseline` is on anomalies.ts's comparison scale — an estimated 1RM for a
 * rep-based set, not a weight — so for `kind === "reps"` it's converted back
 * to a weight for this set's own rep count before comparing against `load`
 * (estimateRepMax is epley1RM's inverse). Skipping that step would compare a
 * weight to a 1RM and print a ratio that doesn't match what was actually
 * lifted. Timed/distance baselines are already a raw load — no conversion.
 */
export function explainFlag(load: number, baseline: number, reps: number, kind: Kind): string {
  const kg = (n: number) => `${round1(n)} kg`;
  const usualLoad = kind === "reps" ? estimateRepMax(baseline, reps) : baseline;
  if (usualLoad <= 0) return `${kg(load)} doesn't match your history for this exercise.`;

  const ratio = load / usualLoad;
  if (ratio >= RATIO_WORTH_NAMING) {
    const n = Math.round(ratio);
    return `${kg(load)} is about ${n} time${n === 1 ? "" : "s"} your usual weight for this exercise.`;
  }
  if (ratio <= 1 / RATIO_WORTH_NAMING) {
    const n = Math.round(1 / ratio);
    const word = FRACTION_WORDS[n] ?? `1/${n}`;
    return `${kg(load)} is about ${word} of your usual weight for this exercise.`;
  }
  return `${kg(load)} doesn't match your usual weight for this exercise (usually about ${kg(usualLoad)}).`;
}

/** What the exercise's all-time heaviest load would become if every set
 *  whose id is in `ids` were corrected to `newLoad` — for the "Heaviest: X to
 *  Y" preview shown before saving. */
export function heaviestAfter(
  sets: ReadonlyArray<{ id?: string; load: number }>,
  ids: ReadonlySet<string>,
  newLoad: number,
): number {
  return sets.reduce((max, s) => Math.max(max, s.id != null && ids.has(s.id) ? newLoad : s.load), 0);
}

/** Dumbbell/kettlebell work is logged per hand, not total — label the field
 *  to match how it was actually entered. No equipment field reaches the
 *  history API (see docs/edit-history-weights.md Step 2's scoped field
 *  list), so this reads the exercise name itself rather than adding one. */
const PER_HAND_PATTERN = /\b(dumbbell|dumbbells|kettlebell|kettlebells|db|kb)\b/i;

export function weightFieldLabel(exerciseName: string): string {
  return PER_HAND_PATTERN.test(exerciseName) ? "Weight (per hand)" : "Weight";
}

/**
 * The one-line before/after summary shown before saving a correction, e.g.
 * "1000 kg to 100 kg. Heaviest: 1000 kg to 120 kg." The heaviest clause is
 * dropped when the correction doesn't move it.
 */
export function describeCorrection(
  oldLoad: number,
  newLoad: number,
  heaviestBefore: number,
  heaviestAfterValue: number,
): string {
  const base = `${round1(oldLoad)} kg to ${round1(newLoad)} kg.`;
  if (heaviestBefore === heaviestAfterValue) return base;
  return `${base} Heaviest: ${round1(heaviestBefore)} kg to ${round1(heaviestAfterValue)} kg.`;
}

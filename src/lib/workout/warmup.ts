/**
 * Ramp-up sets for a main lift.
 *
 * `Exercise.warmupSets` is only a count — the logger used to prefill every
 * warm-up with the working reps and a blank load, so the athlete got N
 * identical placeholder rows and had to work the ramp out on the bar.
 *
 * A ramp does two things at once: reps come DOWN as load goes UP, so the last
 * warm-up rehearses the working set without adding fatigue. The first warm-up
 * matches the working reps, then each drops by one.
 *
 *   Main 5 × 122.5kg, 3 warm-ups →  5 × 77.5   4 × 92.5   3 × 107.5
 *
 * Loads step by 5, 10 or 15kg — the step is chosen to span from the floor up to
 * the working weight, rounded to something loadable rather than an arbitrary
 * fraction.
 */

export type WarmupSet = { reps: number; load: number | null };

/** Steps the athlete can actually make with standard plates. */
const STEPS = [5, 10, 15] as const;

/** Nothing lighter than an empty bar is worth writing down as a set. */
const BAR_KG = 20;

/** Round to the nearest 0.5kg — the smallest pair of plates in most gyms. */
function toPlate(kg: number): number {
  return Math.round(kg * 2) / 2;
}

/** Pick the step that best spans floor → working weight over `count` sets. */
export function rampStep(mainLoad: number, count: number, floor: number): number {
  if (count <= 0) return STEPS[0];
  const span = mainLoad - floor;
  if (span <= 0) return STEPS[0];
  const ideal = span / count;
  // Nearest allowed step, biased to the larger one on a tie so the ramp starts
  // low rather than crowding the working weight.
  return STEPS.reduce((best, s) =>
    Math.abs(s - ideal) < Math.abs(best - ideal) ? s : best,
  STEPS[STEPS.length - 1]);
}

/**
 * Build the ramp.
 *
 * `count` is trusted to already be capped at the number of working sets — that
 * cap is a programming rule, not a display concern, so it belongs where the
 * prescription is made.
 */
export function warmupRamp(
  mainReps: number,
  mainLoad: number | null,
  count: number,
  floor = 50,
): WarmupSet[] {
  if (count <= 0) return [];

  // Reps ladder works with or without a load, so bodyweight lifts still get one.
  const reps = Array.from({ length: count }, (_, i) => Math.max(1, mainReps - i));

  if (mainLoad === null || mainLoad <= 0) {
    return reps.map((r) => ({ reps: r, load: null }));
  }

  // The floor only applies while there is room for it. On a lift at or below
  // the floor, ramp in the smallest step down to the bar instead — a "warm-up"
  // heavier than the working set is worse than none.
  const useFloor = mainLoad > floor;
  const step = useFloor ? rampStep(mainLoad, count, floor) : STEPS[0];
  const lowest = useFloor ? floor : BAR_KG;

  return reps.map((r, i) => {
    // Last warm-up sits one step under the working weight; earlier ones step
    // back from there.
    const raw = mainLoad - step * (count - i);
    return { reps: r, load: toPlate(Math.min(Math.max(raw, lowest), mainLoad - 2.5)) };
  });
}

/**
 * Warm-up count must not exceed the working sets.
 *
 * Ramping for longer than you work is a warm-up that has become the session.
 */
export function cappedWarmupSets(warmupSets: number | null | undefined, workingSets: number): number {
  const requested = Math.max(0, Math.floor(warmupSets ?? 0));
  return Math.min(requested, Math.max(0, Math.floor(workingSets)));
}

/** Main-lift rest, capped. Longer than this and the session stops fitting. */
export function cappedRestSeconds(restSeconds: number | null | undefined, maxSeconds = 180): number | null {
  if (restSeconds === null || restSeconds === undefined) return null;
  return Math.min(Math.max(0, Math.floor(restSeconds)), maxSeconds);
}

/** First integer in a rep prescription ("8-10" → 8, "AMRAP" → null). */
export function leadReps(reps: string): number | null {
  const m = String(reps ?? "").match(/\d+/);
  if (!m) return null;
  const n = Number(m[0]);
  return Number.isFinite(n) && n > 0 ? n : null;
}

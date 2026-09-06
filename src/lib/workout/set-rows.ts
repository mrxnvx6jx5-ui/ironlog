/**
 * How an exercise's set entries divide into rounds and sides.
 *
 * The logger renders sets in two places — the single exercise card, and the
 * superset block that interleaves a round of each movement. They had their own
 * copies of the row markup, and the copies drifted: when timed exercises got a
 * clock it was added to the card only, so a plank supersetted with anything
 * fell through to a reps box whose prescription was "1". This module is the
 * shared answer both renderers ask, so a rule stated once holds in both.
 *
 * Side is derived from POSITION rather than stored on the entry. A per-side
 * movement is built, grown and trimmed a round at a time, so position always
 * holds the invariant that matters — left leads — and deriving it means an
 * entry can never carry a label that disagrees with where it sits.
 */

import { SIDES, type Side } from "@/lib/workout/duration";

/** One rendered set row. */
export type SetRow<T> = {
  /** Position in the exercise's set array — what every mutator is keyed by. */
  index: number;
  entry: T;
  /** 0-based round. A per-side movement puts two rows in each round. */
  round: number;
  /** "L" / "R" on a per-side movement, null on a two-sided one. */
  side: Side | null;
};

/** Entries per round: 2 for a per-side movement, 1 otherwise. Never below 1. */
export const normaliseStride = (stride: number): number =>
  Math.max(1, Math.floor(stride) || 1);

/** Every set of one exercise, tagged with its round and side. */
export function setRows<T>(entries: T[], stride: number): SetRow<T>[] {
  const step = normaliseStride(stride);
  return entries.map((entry, index) => ({
    index,
    entry,
    round: Math.floor(index / step),
    side: step === 1 ? null : SIDES[index % step] ?? null,
  }));
}

/** Just the rows belonging to one round. Empty once the exercise runs out. */
export function roundRows<T>(entries: T[], stride: number, round: number): SetRow<T>[] {
  return setRows(entries, stride).filter((row) => row.round === round);
}

/** How many rounds an exercise's entries make up. */
export const roundCount = (entryCount: number, stride: number): number =>
  Math.ceil(Math.max(0, entryCount) / normaliseStride(stride));

/**
 * What the clock counts down from for one set.
 *
 * The entry's own seconds first — it holds any per-exercise retarget, and after
 * the set is done it holds what was actually held. Then the prescription, then
 * a floor, so a timed exercise never renders a clock reading zero.
 */
export const DEFAULT_TIMED_SECONDS = 30;

export function timerTarget(
  entry: { seconds?: string } | undefined,
  ex: { durationSeconds?: number | null },
): number {
  return Number(entry?.seconds) || ex.durationSeconds || DEFAULT_TIMED_SECONDS;
}

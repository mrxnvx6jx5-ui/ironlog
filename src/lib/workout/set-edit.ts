/**
 * Removing a set from the logger, and undoing it.
 *
 * Pulled out of the page so the one rule that matters — undo puts the set back
 * exactly where it was, both sides of a per-side pair together — is provable
 * without a browser. See docs/ui-refactor.md, problem #3: the old
 * `removeSet` just filtered the array and threw the removed entry away.
 *
 * Side is derived from position (lib/workout/set-rows), so "exact position" is
 * the whole of the guarantee: splice the removed block back in at the index it
 * came from and the left/right labelling looks after itself.
 */

import { normaliseStride } from "@/lib/workout/set-rows";

export type RemovedBlock<T> = {
  /** Index in the exercise's set array the block started at. */
  startIndex: number;
  /** The removed entries, in order — one for a plain set, two for a per-side round. */
  entries: T[];
};

/**
 * Remove the round at index `i` (its whole per-side pair, if it has one).
 *
 * Returns null when there's nothing left to remove: an exercise always keeps
 * at least one round, same as the logger did before undo existed.
 */
export function removeSetAt<T>(
  entries: T[],
  i: number,
  stride: number,
): { sets: T[]; removed: RemovedBlock<T> } | null {
  const step = normaliseStride(stride);
  if (entries.length <= step) return null;
  if (i < 0 || i >= entries.length) return null;

  const startIndex = Math.floor(i / step) * step;
  const removed = entries.slice(startIndex, startIndex + step);
  const sets = [...entries.slice(0, startIndex), ...entries.slice(startIndex + step)];
  return { sets, removed: { startIndex, entries: removed } };
}

/**
 * Put a removed block back where it came from.
 *
 * Clamped to the current length so undoing after the array has since shrunk
 * (the athlete removed something else in the meantime) still inserts
 * somewhere valid rather than throwing — it lands at the end instead of at an
 * index that no longer exists.
 */
export function restoreRemoved<T>(entries: T[], removed: RemovedBlock<T>): T[] {
  const at = Math.min(Math.max(0, removed.startIndex), entries.length);
  return [...entries.slice(0, at), ...removed.entries, ...entries.slice(at)];
}

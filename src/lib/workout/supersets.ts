/**
 * When a superset earns its rest.
 *
 * A superset is one set of each movement in order, then repeat — so the rest
 * belongs at the end of the *round*, not after each exercise in it. The logger
 * used to start the timer on every tick, which meant ticking A in an A/B pair
 * kicked off ninety seconds of rest while the athlete was walking to B. The
 * countdown was wrong, the bell rang at the wrong moment, and the only way to
 * use it was to ignore it.
 *
 * Grouping comes from two places and both count: a `superset` section the
 * program declared, and the client-side groups an athlete builds mid-workout by
 * pairing exercises. Neither is visible from a set-tick alone, hence the peer
 * map. None of this touches React.
 */

import type { Section } from "@/lib/workout/session-view";

/** Only `done` matters here; the rest of a set entry is irrelevant. */
export type SetLike = { done: boolean };

/** A section is performed as a superset if the program says so, or it's a client group. */
export const isSupersetSection = (s: Pick<Section, "type" | "key">) =>
  s.type === "superset" || s.key.startsWith("ss-");

/**
 * exerciseId -> the exercises performed back-to-back with it, itself included.
 *
 * Only real groups (two or more) are listed. An exercise with no entry is a
 * straight-sets exercise and rests on its own tick, as it always has.
 *
 * Client-side groups win over the section they came from: pairing an exercise
 * mid-workout is a deliberate, later decision than whatever the program said.
 */
export function supersetPeers(
  sections: Section[],
  clientGroups: Record<string, string[]> = {},
): Record<string, string[]> {
  const peers: Record<string, string[]> = {};

  for (const section of sections) {
    if (!isSupersetSection(section)) continue;
    const ids = section.exercises.map((e) => e.id);
    if (ids.length < 2) continue;
    for (const id of ids) peers[id] = ids;
  }

  for (const ids of Object.values(clientGroups)) {
    if (!ids || ids.length < 2) continue;
    for (const id of ids) peers[id] = ids;
  }

  return peers;
}

/**
 * Has the round just been finished?
 *
 * A round is done when every exercise in the group that *has* a set at this
 * position has ticked it. Members are allowed to differ in length — the logger
 * lets you add a set to one movement of a pair — and a member that has run out
 * of sets simply isn't part of this round rather than blocking it forever.
 *
 * `sets` must already reflect the tick being judged; this reads state, it
 * doesn't guess at it.
 */
export function isRoundComplete(
  peers: string[],
  sets: Record<string, SetLike[]>,
  index: number,
): boolean {
  const participating = peers.filter((id) => (sets[id] ?? [])[index] !== undefined);
  if (participating.length === 0) return false;
  return participating.every((id) => sets[id][index].done);
}

/**
 * Should ticking set `index` of `exerciseId` start the rest timer?
 *
 * Straight sets: yes, immediately. In a superset: only once the round is
 * complete, so the countdown starts when the athlete actually starts resting.
 */
export function shouldStartRest(
  exerciseId: string,
  index: number,
  sets: Record<string, SetLike[]>,
  peers: Record<string, string[]>,
): boolean {
  const group = peers[exerciseId];
  if (!group || group.length < 2) return true;
  return isRoundComplete(group, sets, index);
}

/**
 * How long the block rests: the longest rest among the exercises that finished
 * together.
 *
 * A pair of a 90s main lift and a 60s accessory needs 90. Taking whichever
 * movement happened to be ticked last would make the rest depend on the order
 * the athlete worked through the round, which is not a property of the
 * programming.
 */
export function restSecondsFor(
  exIds: string[],
  restByExercise: Record<string, number>,
  fallback: number,
): number {
  if (exIds.length === 0) return 0;
  return Math.max(...exIds.map((id) => restByExercise[id] ?? fallback));
}

/**
 * Whole-exercise logging ("Log all & next"): does completing `exIds` finish
 * everything that rests together? Completing one movement of a pair shouldn't
 * start the clock; completing the whole block should.
 */
export function completesRestGroup(exIds: string[], peers: Record<string, string[]>): boolean {
  if (exIds.length === 0) return false;
  const group = peers[exIds[0]];
  if (!group || group.length < 2) return true;
  const completing = new Set(exIds);
  return group.every((id) => completing.has(id));
}

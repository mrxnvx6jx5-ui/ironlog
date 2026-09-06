/**
 * Crash-safe workout logging: the snapshot the logger checkpoints to the
 * database, and the pure rules for when to write it and how to restore it.
 *
 * A session used to live only in React state until Finish was pressed, so a
 * closed tab or a flat battery lost every set logged. The logger now writes a
 * SessionProgress draft each time an exercise or a section is completed —
 * those are the natural commit points, and they're also when the athlete has
 * most to lose. None of this touches React, so the interesting parts (what
 * counts as complete, when a checkpoint is due, what survives a session whose
 * template has since changed) are testable directly.
 */

import type { Exercise, Section } from "@/lib/workout/session-view";

/** Bumped when the snapshot shape changes; older drafts are then ignored. */
// 2: a timed per-side movement became two entries per round (left, right).
// A v1 draft has one entry where the logger now expects a pair, which would
// group its rounds wrongly — discarding it is better than restoring it skewed.
export const PROGRESS_VERSION = 2;

/** One logged set, exactly as the logger holds it (strings — these are inputs). */
// Side is not stored: it is derived from an entry's position (see
// lib/workout/set-rows), so a restored draft can't carry a label that
// disagrees with where the entry sits.
export type ProgressSet = { reps: string; load: string; done: boolean; warmup: boolean; seconds?: string };

export type ProgressSets = Record<string, ProgressSet[]>;

export type ProgressSnapshot = {
  version: number;
  /** exerciseId -> its sets, warm-ups included. */
  sets: ProgressSets;
  /** AMRAP sections: completed rounds, by section key. */
  roundsBySection: Record<string, number>;
  /** AMRAP/interval sections: the reps/load used per exercise. */
  roundEx: Record<string, { reps: string; load: string }>;
  /** Rounds sections marked complete, by section key. */
  sectionDone: Record<string, boolean>;
  /** Exercises pulled in from the library mid-session. */
  addedIds: string[];
  /** Session-local supersets: groupId -> ordered exercise ids. */
  supersetGroups: Record<string, string[]>;
  /**
   * Travel-mode stand-ins, by the programmed exercise each replaces.
   *
   * These have to be checkpointed like anything else. A stand-in exists only in
   * the client until the workout is submitted, so without it a resumed session
   * would come back as the programmed exercise with the stand-in's logged sets
   * discarded — the exact loss this whole mechanism exists to prevent, hitting
   * precisely the athlete who is away from their gym.
   *
   * Optional: drafts written before travel mode shipped simply have no swaps.
   */
  swaps?: Record<string, Exercise>;
};

/** A draft as the API returns it. */
export type SavedProgress = {
  state: ProgressSnapshot;
  durationSeconds: number;
  updatedAt: string;
};

/** Rounds-based sections are completed as a whole, not set by set. */
export const isRoundsSection = (type?: string) => type === "amrap" || type === "interval";

/** Working (non-warm-up) sets. History and completion both ignore warm-ups. */
const working = (entries: ProgressSet[] | undefined) => (entries ?? []).filter((s) => !s.warmup);

/** True once every working set of an exercise is ticked done. */
export function isExerciseComplete(sets: ProgressSets, exerciseId: string): boolean {
  const w = working(sets[exerciseId]);
  return w.length > 0 && w.every((s) => s.done);
}

/** Exercise ids whose working sets are all done, in a stable order. */
export function completedExerciseIds(sets: ProgressSets): string[] {
  return Object.keys(sets)
    .filter((id) => isExerciseComplete(sets, id))
    .sort();
}

/**
 * Section keys that are complete: a rounds section once its timer finished or
 * the athlete marked it done, any other section once all of its exercises are.
 */
export function completedSectionKeys(
  sections: Section[],
  sets: ProgressSets,
  sectionDone: Record<string, boolean>,
): string[] {
  return sections
    .filter((sec) =>
      isRoundsSection(sec.type)
        ? !!sectionDone[sec.key]
        : sec.exercises.length > 0 && sec.exercises.every((ex) => isExerciseComplete(sets, ex.id)),
    )
    .map((sec) => sec.key);
}

/**
 * A stable string that changes exactly when something finishes — an exercise or
 * a section. The logger saves whenever it changes, which is what "saved on
 * completion of exercises and sections" means in practice: editing a set that
 * isn't ticked yet doesn't hit the database, ticking the last set of an
 * exercise does.
 *
 * Un-ticking is a change too, so undoing a mistake is checkpointed as well —
 * otherwise a resumed session would restore work the athlete had removed.
 */
export function checkpointSignature(
  sections: Section[],
  sets: ProgressSets,
  sectionDone: Record<string, boolean>,
  roundsBySection: Record<string, number>,
): string {
  const rounds = Object.keys(roundsBySection)
    .sort()
    .filter((k) => (roundsBySection[k] ?? 0) > 0)
    .map((k) => `${k}:${roundsBySection[k]}`);
  return [
    completedExerciseIds(sets).join(","),
    completedSectionKeys(sections, sets, sectionDone).join(","),
    rounds.join(","),
  ].join("|");
}

/** Nothing has been completed yet — no signature has any content. */
export const isEmptySignature = (sig: string) => sig === "||";

/**
 * Is a saved draft worth offering to resume? A draft with no ticked set, no
 * completed section and no rounds is just a prefilled form — restoring it would
 * be indistinguishable from starting fresh, so don't interrupt to ask.
 */
export function hasLoggedWork(snapshot: ProgressSnapshot | null | undefined): boolean {
  if (!snapshot) return false;
  if (Object.values(snapshot.sets ?? {}).some((entries) => working(entries).some((s) => s.done))) return true;
  if (Object.values(snapshot.sectionDone ?? {}).some(Boolean)) return true;
  return Object.values(snapshot.roundsBySection ?? {}).some((r) => (r ?? 0) > 0);
}

/** How much is in a draft, for the "resume?" prompt. */
export function describeProgress(snapshot: ProgressSnapshot): { sets: number; exercises: number } {
  const done = Object.values(snapshot.sets ?? {}).flatMap((entries) => working(entries).filter((s) => s.done));
  return { sets: done.length, exercises: completedExerciseIds(snapshot.sets ?? {}).length };
}

/**
 * Merge a saved draft onto a freshly prefilled session.
 *
 * The session can have changed since the draft was written — a program can be
 * regenerated, and the logger itself can add or remove exercises mid-workout.
 * So the fresh prefill is the shape of truth and the draft only supplies values
 * for exercises that still exist. An exercise the draft doesn't know about
 * keeps its prefill rather than vanishing.
 *
 * A draft from an older snapshot version is discarded outright: guessing at a
 * shape we no longer understand risks restoring wrong loads, which is worse
 * than restoring nothing.
 */
export function restoreSnapshot(
  snapshot: ProgressSnapshot | null | undefined,
  fresh: ProgressSets,
): {
  restored: boolean;
  sets: ProgressSets;
  roundsBySection: Record<string, number>;
  roundEx: Record<string, { reps: string; load: string }>;
  sectionDone: Record<string, boolean>;
  supersetGroups: Record<string, string[]>;
  swaps: Record<string, Exercise>;
} {
  const empty = {
    restored: false,
    sets: fresh,
    roundsBySection: {},
    roundEx: {},
    sectionDone: {},
    supersetGroups: {},
    swaps: {},
  };
  if (!snapshot || snapshot.version !== PROGRESS_VERSION) return empty;

  const live = new Set(Object.keys(fresh));

  // Travel-mode stand-ins are part of the session as trained, so they count as
  // live and their sets survive like any other exercise's — they just aren't in
  // the fresh prefill, because they only exist in the client. A stand-in whose
  // programmed slot has since gone is dropped along with the slot.
  const swaps: Record<string, Exercise> = {};
  for (const [programmedId, standIn] of Object.entries(snapshot.swaps ?? {})) {
    if (!live.has(programmedId) || !standIn?.id) continue;
    swaps[programmedId] = standIn;
    live.add(standIn.id);
  }

  const sets: ProgressSets = { ...fresh };
  for (const [exId, entries] of Object.entries(snapshot.sets ?? {})) {
    if (live.has(exId) && Array.isArray(entries) && entries.length > 0) sets[exId] = entries;
  }

  // A superset whose partner has since gone would render a group of one.
  const supersetGroups: Record<string, string[]> = {};
  for (const [gid, ids] of Object.entries(snapshot.supersetGroups ?? {})) {
    const kept = (ids ?? []).filter((id) => live.has(id));
    if (kept.length >= 2) supersetGroups[gid] = kept;
  }

  const roundEx: Record<string, { reps: string; load: string }> = {};
  for (const [exId, v] of Object.entries(snapshot.roundEx ?? {})) {
    if (live.has(exId)) roundEx[exId] = v;
  }

  return {
    restored: true,
    sets,
    roundsBySection: { ...(snapshot.roundsBySection ?? {}) },
    roundEx,
    sectionDone: { ...(snapshot.sectionDone ?? {}) },
    supersetGroups,
    swaps,
  };
}

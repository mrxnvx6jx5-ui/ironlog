/**
 * Turn confirmed sets into the workout-shaped payload the import endpoint
 * writes. One workout per calendar date, matching how the rest of the app
 * treats history (the calendar heatmap and PB timeline both key off the day).
 */

import { toKg } from "./parse";
import type { ParsedSet, Unit } from "./types";

/** A single logged set, load already converted to kg. */
export type ImportSet = { reps: number; load: number };

export type ImportExercise = {
  libraryExerciseId: string;
  /** The name as written in the sheet — kept for the result summary only. */
  sourceName: string;
  sets: ImportSet[];
};

export type ImportWorkout = {
  /** `YYYY-MM-DD`. */
  date: string;
  exercises: ImportExercise[];
};

/**
 * Confirmed mapping from the preview screen: lowercased source name →
 * library id, or null for "don't import this exercise".
 */
export type NameMapping = Record<string, string | null>;

export type GroupResult = {
  workouts: ImportWorkout[];
  /** Sets dropped because their exercise was left unmapped or skipped. */
  skippedSets: number;
  /** Distinct source names that were skipped. */
  skippedNames: string[];
};

/** Key a source name the same way everywhere, so lookups can't drift. */
export function mappingKey(sourceName: string): string {
  return sourceName.trim().toLowerCase();
}

/**
 * Group sets into per-date workouts, applying the confirmed name mapping and
 * converting load to kg. Sets whose exercise is unmapped are counted out rather
 * than silently dropped, so the UI can report them.
 *
 * Order is preserved: workouts oldest-first, exercises in first-seen order
 * within a workout, sets in sheet order.
 */
export function groupIntoWorkouts(
  sets: ParsedSet[],
  mapping: NameMapping,
  unit: Unit,
): GroupResult {
  const byDate = new Map<string, Map<string, ImportExercise>>();
  const skippedNames = new Set<string>();
  let skippedSets = 0;

  for (const set of sets) {
    const libraryExerciseId = mapping[mappingKey(set.exerciseName)] ?? null;
    if (!libraryExerciseId) {
      skippedSets++;
      skippedNames.add(set.exerciseName);
      continue;
    }

    let exercises = byDate.get(set.date);
    if (!exercises) {
      exercises = new Map();
      byDate.set(set.date, exercises);
    }

    let exercise = exercises.get(libraryExerciseId);
    if (!exercise) {
      exercise = { libraryExerciseId, sourceName: set.exerciseName, sets: [] };
      exercises.set(libraryExerciseId, exercise);
    }

    exercise.sets.push({ reps: set.reps, load: toKg(set.weight, unit) });
  }

  const workouts: ImportWorkout[] = [...byDate.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, exercises]) => ({ date, exercises: [...exercises.values()] }));

  return { workouts, skippedSets, skippedNames: [...skippedNames] };
}

/** Headline counts for the preview screen. */
export type ImportSummary = {
  workouts: number;
  exercises: number;
  sets: number;
  /** `YYYY-MM-DD`, or null when there is nothing to import. */
  firstDate: string | null;
  lastDate: string | null;
};

export function summarise(workouts: ImportWorkout[]): ImportSummary {
  const sets = workouts.reduce(
    (a, w) => a + w.exercises.reduce((b, e) => b + e.sets.length, 0),
    0,
  );
  const exercises = workouts.reduce((a, w) => a + w.exercises.length, 0);
  return {
    workouts: workouts.length,
    exercises,
    sets,
    firstDate: workouts.length ? workouts[0].date : null,
    lastDate: workouts.length ? workouts[workouts.length - 1].date : null,
  };
}

/**
 * The rep range a set list covers, for the Exercise template row
 * (`Exercise.reps` is a required string). `8` when uniform, `6-10` otherwise.
 */
export function repRange(sets: ImportSet[]): string {
  if (sets.length === 0) return "0";
  const reps = sets.map((s) => s.reps);
  const min = Math.min(...reps);
  const max = Math.max(...reps);
  return min === max ? String(min) : `${min}-${max}`;
}

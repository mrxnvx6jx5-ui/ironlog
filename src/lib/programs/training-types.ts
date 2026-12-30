// The single definition of "exercise type" (Weights, HIIT, Cardio, Yoga,
// Pilates, Mobility, Plyometrics) — the New program screen, the generation
// API and the prompt builder all use this, so a type's qualifying rule is
// never defined twice. See docs/program-creation.md.
//
// Five of the seven types are read straight off LibraryExercise.category.
// Yoga and Pilates are not — nothing in `category` says "yoga" (see Step 1's
// library count) — so those two are read off `disciplines` instead, a tag
// added specifically because no existing field could carry it.

import { z } from "zod";

export type TrainingTypeId =
  | "weights"
  | "hiit"
  | "cardio"
  | "yoga"
  | "pilates"
  | "mobility"
  | "plyometrics";

export type TrainingType = {
  id: TrainingTypeId;
  label: string;
};

export const TRAINING_TYPES: TrainingType[] = [
  { id: "weights", label: "Weights" },
  { id: "hiit", label: "HIIT" },
  { id: "cardio", label: "Cardio" },
  { id: "yoga", label: "Yoga" },
  { id: "pilates", label: "Pilates" },
  { id: "mobility", label: "Mobility" },
  { id: "plyometrics", label: "Plyometrics" },
];

export const TRAINING_TYPE_IDS: TrainingTypeId[] = TRAINING_TYPES.map((t) => t.id);

/** The one Zod validator for a training type id — the request schema
 *  (/api/ai), the preferences schema and the generated-program schema all
 *  validate against this instead of each declaring their own enum. */
export const trainingTypeIdSchema = z.enum(TRAINING_TYPE_IDS as [TrainingTypeId, ...TrainingTypeId[]]);

/** A type is disabled on the New program screen below this many qualifying
 *  exercises for the athlete's equipment — see docs/program-creation.md
 *  ("Start with a minimum of 8 and keep the number as a constant"). */
export const MIN_QUALIFYING_EXERCISES = 8;

const WEIGHTS_CATEGORIES = new Set(["resistance", "olympic"]);
/** Cardio, conditioning and plyometric work, as named categories — plus any
 *  bodyweight exercise regardless of category ("suitable bodyweight
 *  exercises" in the doc's own wording), since a HIIT circuit routinely
 *  borrows a bodyweight squat or push-up that's filed under "resistance". */
const HIIT_CATEGORIES = new Set(["cardio", "conditioning", "plyometric"]);

/** The minimal shape training-type qualification needs — a subset of
 *  LibraryExercise, so callers can pass the real row or a lighter query
 *  result without reshaping it. */
export type QualifyingExercise = {
  category: string;
  equipment?: string | null;
  disciplines?: string[] | null;
};

/** Whether `exercise` counts toward `typeId`. An exercise can qualify for
 *  more than one type (e.g. a bodyweight squat is both Weights and HIIT). */
export function exerciseQualifiesForType(exercise: QualifyingExercise, typeId: TrainingTypeId): boolean {
  switch (typeId) {
    case "weights":
      return WEIGHTS_CATEGORIES.has(exercise.category);
    case "hiit":
      return HIIT_CATEGORIES.has(exercise.category) || exercise.equipment === "bodyweight";
    case "cardio":
      return exercise.category === "cardio";
    case "yoga":
      return (exercise.disciplines ?? []).includes("yoga");
    case "pilates":
      return (exercise.disciplines ?? []).includes("pilates");
    case "mobility":
      return exercise.category === "mobility";
    case "plyometrics":
      return exercise.category === "plyometric";
    default:
      return false;
  }
}

/** Every type `exercise` qualifies for, in TRAINING_TYPES order. */
export function qualifyingTypesFor(exercise: QualifyingExercise): TrainingTypeId[] {
  return TRAINING_TYPE_IDS.filter((id) => exerciseQualifiesForType(exercise, id));
}

export function trainingTypeLabel(id: TrainingTypeId): string {
  return TRAINING_TYPES.find((t) => t.id === id)?.label ?? id;
}

/**
 * UI refactor Step 0 (docs/ui-refactor.md): invented data for the /dev/log-preview
 * page. One session carries every workout state the step asks to be covered —
 * normal sets, a long exercise name, a superset, per-side, timed, distance and
 * AMRAP work — plus two saved-progress drafts ("resting", "all done") that let
 * the preview reach a mid-session or finished state in one click instead of
 * requiring a real completion to be clicked through by hand.
 *
 * Shapes mirror src/lib/workout/session-view.ts's Session/Exercise/SessionSection
 * and src/lib/workout/progress.ts's ProgressSnapshot exactly — this is fixture
 * data for the real components, not a simplified stand-in.
 */

import type { Exercise, Session, SessionSection } from "@/lib/workout/session-view";
import { PROGRESS_VERSION, type ProgressSnapshot } from "@/lib/workout/progress";

const library = (over: Partial<NonNullable<Exercise["library"]>>): Exercise["library"] => ({
  instructions: "Brace, move under control, and keep the working range consistent set to set.",
  videoUrl: null,
  category: "strength",
  equipment: "barbell",
  muscleGroup: "legs",
  content: null,
  ...over,
});

// Deliberately the longest, most real-looking name in the library — this is
// also the "long exercise name" state (problem #5): it sits in the SAME header
// row as the Core lift badge and the REST stepper.
const SQUAT_NAME = "Low-Bar Back Squat (Competition Stance, Pause Variation)";

export const SECTIONS: SessionSection[] = [
  { id: "core", name: "Main lift", type: "straight", timeCapSeconds: null, workSeconds: null, restSeconds: null, setsPerRound: null, roundRestSeconds: null, rounds: null, order: 0 },
  { id: "ss-1", name: "Superset A", type: "superset", timeCapSeconds: null, workSeconds: null, restSeconds: null, setsPerRound: null, roundRestSeconds: null, rounds: null, order: 1 },
  { id: "acc", name: "Accessories", type: "straight", timeCapSeconds: null, workSeconds: null, restSeconds: null, setsPerRound: null, roundRestSeconds: null, rounds: null, order: 2 },
  { id: "finisher", name: "Finisher", type: "amrap", timeCapSeconds: 600, workSeconds: null, restSeconds: null, setsPerRound: null, roundRestSeconds: null, rounds: null, order: 3 },
];

export const EXERCISES: Exercise[] = [
  {
    id: "ex-squat", name: SQUAT_NAME, role: "core", sectionId: "core", order: 0,
    sets: 3, warmupSets: 2, reps: "5", loadTarget: 120, restSeconds: 150, supersetGroup: null,
    libraryExerciseId: "lib-squat",
    library: library({ equipment: "barbell", muscleGroup: "legs", category: "strength" }),
  },
  {
    id: "ex-bench", name: "Dumbbell Bench Press", role: "accessory", sectionId: "ss-1", order: 1,
    sets: 3, warmupSets: 0, reps: "10", loadTarget: 30, restSeconds: 90, supersetGroup: "A",
    libraryExerciseId: "lib-bench",
    library: library({ equipment: "dumbbell", muscleGroup: "chest" }),
  },
  {
    id: "ex-row", name: "Seated Cable Row", role: "accessory", sectionId: "ss-1", order: 2,
    sets: 3, warmupSets: 0, reps: "12", loadTarget: 55, restSeconds: 90, supersetGroup: "A",
    libraryExerciseId: "lib-row",
    library: library({ equipment: "cable", muscleGroup: "back" }),
  },
  {
    id: "ex-plank", name: "Plank", role: "accessory", sectionId: "acc", order: 3,
    sets: 3, warmupSets: 0, reps: "1", durationSeconds: 45, loadTarget: null, restSeconds: 45, supersetGroup: null,
    libraryExerciseId: "lib-plank",
    library: library({ equipment: "bodyweight", muscleGroup: "core", category: "core" }),
  },
  {
    id: "ex-carry", name: "Suitcase Carry", role: "accessory", sectionId: "acc", order: 4,
    sets: 3, warmupSets: 0, reps: "1", distanceMeters: 20, perSide: true, notes: "each side",
    loadTarget: 24, restSeconds: 60, supersetGroup: null,
    libraryExerciseId: "lib-carry",
    library: library({ equipment: "kettlebell", muscleGroup: "core", category: "strength" }),
  },
  {
    id: "ex-burpee", name: "Burpees", role: "accessory", sectionId: "finisher", order: 5,
    sets: 1, warmupSets: 0, reps: "10", loadTarget: null, restSeconds: 0, supersetGroup: null,
    libraryExerciseId: "lib-burpee",
    library: library({ equipment: "bodyweight", muscleGroup: "full_body", category: "conditioning" }),
  },
  {
    id: "ex-kbswing", name: "Kettlebell Swings", role: "accessory", sectionId: "finisher", order: 6,
    sets: 1, warmupSets: 0, reps: "15", loadTarget: 24, restSeconds: 0, supersetGroup: null,
    libraryExerciseId: "lib-kbswing",
    library: library({ equipment: "kettlebell", muscleGroup: "full_body", category: "conditioning" }),
  },
];

export const MIXED_SESSION: Session = {
  id: "dev-session-mixed",
  name: "Full Body — Strength Day",
  exercises: EXERCISES,
  sections: SECTIONS,
};

/** No lifting history — every exercise prefills from the program, not a last set. */
export const EMPTY_LAST_SETS: Record<string, never[]> = {};

/**
 * Resting state: the squat's warm-ups and first two working sets are already
 * ticked; the third is not. Ticking it in the preview completes the round and
 * starts the 150s rest the exercise is configured for — the same path a real
 * tick takes (src/app/(dashboard)/log/page.tsx `toggleSet` → `shouldStartRest`).
 */
export function buildRestingDraft(): ProgressSnapshot {
  return {
    version: PROGRESS_VERSION,
    sets: {
      "ex-squat": [
        { reps: "5", load: "70", done: true, warmup: true },
        { reps: "5", load: "95", done: true, warmup: true },
        { reps: "5", load: "120", done: true, warmup: false },
        { reps: "5", load: "120", done: true, warmup: false },
        { reps: "5", load: "120", done: false, warmup: false },
      ],
    },
    roundsBySection: {},
    roundEx: {},
    sectionDone: {},
    addedIds: [],
    supersetGroups: {},
    swaps: {},
  };
}

/**
 * A set entry as the logger's own component state holds it (SetEntry in
 * log/page.tsx) — a strict superset of ProgressSet (adds `distance`, used by
 * distance-based exercises like the carry below). restoreSnapshot only ever
 * copies these straight into that same state, so the extra field survives the
 * round trip; it just isn't part of ProgressSet's own (narrower) type.
 */
type DevSetEntry = { reps: string; load: string; done: boolean; warmup: boolean; seconds?: string; distance?: string };

/** Every working set, in every state (straight, superset, timed, per-side
 *  distance), ticked done; the AMRAP finisher marked complete. */
export function buildAllDoneDraft(): ProgressSnapshot {
  const sets: Record<string, DevSetEntry[]> = {
    "ex-squat": [
      { reps: "5", load: "70", done: true, warmup: true },
      { reps: "5", load: "95", done: true, warmup: true },
      { reps: "5", load: "120", done: true, warmup: false },
      { reps: "5", load: "120", done: true, warmup: false },
      { reps: "5", load: "120", done: true, warmup: false },
    ],
    "ex-bench": [
      { reps: "10", load: "30", done: true, warmup: false },
      { reps: "10", load: "30", done: true, warmup: false },
      { reps: "10", load: "30", done: true, warmup: false },
    ],
    "ex-row": [
      { reps: "12", load: "55", done: true, warmup: false },
      { reps: "12", load: "55", done: true, warmup: false },
      { reps: "12", load: "55", done: true, warmup: false },
    ],
    "ex-plank": [
      { reps: "1", load: "", done: true, warmup: false, seconds: "45" },
      { reps: "1", load: "", done: true, warmup: false, seconds: "45" },
      { reps: "1", load: "", done: true, warmup: false, seconds: "40" },
    ],
    // Per-side: six logged entries (left, right) × 3 rounds, not three.
    "ex-carry": Array.from({ length: 6 }, () => ({ reps: "1", load: "24", done: true, warmup: false, distance: "20" })),
  };
  const snapshot = {
    version: PROGRESS_VERSION,
    sets,
    roundsBySection: { finisher: 5 },
    roundEx: {},
    sectionDone: { finisher: true },
    addedIds: [],
    supersetGroups: {},
    swaps: {},
  };
  return snapshot as ProgressSnapshot;
}

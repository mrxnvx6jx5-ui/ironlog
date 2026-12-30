/**
 * Admin UI Step 2 (docs/admin-ui.md): invented library rows for the admin
 * library dev previews — one of every status, plus the renamed, no-type,
 * cues-editable and read-only-archived cases the doc's test list names.
 */

export type DevLibraryExercise = {
  id: string; name: string; category: string; muscleGroup: string; equipment: string | null;
  instructions: string; videoUrl: string | null; isActive: boolean; isArchived: boolean;
  status: "available" | "inactive" | "archived";
  types: string[]; disciplines: string[]; source: string | null; previousName: string | null;
  cues: string[] | null; commonMistake: string | null; hasArtwork: boolean;
};

export const BACK_SQUAT: DevLibraryExercise = {
  id: "11111111-1111-4111-8111-111111111111", name: "Back Squat", category: "resistance",
  muscleGroup: "quads", equipment: "barbell", instructions: "Bar on back, squat down, stand up.",
  videoUrl: null, isActive: true, isArchived: false, status: "available",
  types: ["weights"], disciplines: [], source: "github", previousName: null,
  cues: ["Brace before you unrack", "Knees track your toes", "Drive through the whole foot"],
  commonMistake: "Letting the knees cave in on the way up.", hasArtwork: true,
};

export const BARBELL_HIP_THRUST: DevLibraryExercise = {
  id: "22222222-2222-4222-8222-222222222222", name: "Barbell Hip Thrust", category: "resistance",
  muscleGroup: "glutes", equipment: "barbell", instructions: "Shoulders on bench, drive hips up.",
  videoUrl: null, isActive: true, isArchived: false, status: "available",
  types: ["weights"], disciplines: [], source: "github", previousName: "Hip Thrust (Barbell)",
  cues: null, commonMistake: null, hasArtwork: false,
};

export const CHILDS_POSE: DevLibraryExercise = {
  id: "33333333-3333-4333-8333-333333333333", name: "Child's Pose", category: "mobility",
  muscleGroup: "back", equipment: null, instructions: "Kneel, sit back, reach forward.",
  videoUrl: null, isActive: true, isArchived: false, status: "available",
  types: ["yoga", "mobility"], disciplines: ["yoga"], source: "github", previousName: null,
  cues: null, commonMistake: null, hasArtwork: true,
};

export const MYSTERY_MOVE: DevLibraryExercise = {
  id: "44444444-4444-4444-8444-444444444444", name: "Mystery Move", category: "accessory",
  muscleGroup: "full_body", equipment: null, instructions: "A legacy import with no modern category.",
  videoUrl: null, isActive: true, isArchived: false, status: "available",
  types: [], disciplines: [], source: null, previousName: null,
  cues: null, commonMistake: null, hasArtwork: false,
};

export const RETIRED_CURL: DevLibraryExercise = {
  id: "55555555-5555-4555-8555-555555555555", name: "Retired Curl", category: "resistance",
  muscleGroup: "biceps", equipment: "dumbbell", instructions: "Curl the dumbbells.",
  videoUrl: null, isActive: false, isArchived: false, status: "inactive",
  types: ["weights"], disciplines: [], source: "custom", previousName: null,
  cues: null, commonMistake: null, hasArtwork: false,
};

export const OLD_BENCH_PRESS: DevLibraryExercise = {
  id: "66666666-6666-4666-8666-666666666666", name: "Flat Bench Press", category: "resistance",
  muscleGroup: "chest", equipment: "barbell", instructions: "Lower the bar to the chest, press up.",
  videoUrl: null, isActive: true, isArchived: true, status: "archived",
  types: ["weights"], disciplines: [], source: "legacy", previousName: "Barbell Bench Press",
  cues: null, commonMistake: null, hasArtwork: false,
};

export const DEV_LIBRARY: DevLibraryExercise[] = [
  BACK_SQUAT, BARBELL_HIP_THRUST, CHILDS_POSE, MYSTERY_MOVE, RETIRED_CURL, OLD_BENCH_PRESS,
];

export const DEV_SUGGESTIONS = [
  { text: "Nordic Curl", count: 4, lastSeen: "2026-12-20T00:00:00.000Z" },
  { text: "Back Squat", count: 2, lastSeen: "2026-12-18T00:00:00.000Z" }, // matches an available exercise — hidden
];

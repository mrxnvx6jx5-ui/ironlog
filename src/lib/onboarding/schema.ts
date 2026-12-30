import { z } from "zod";
import { TRAINING_TYPE_IDS, trainingTypeIdSchema } from "@/lib/programs/training-types";

export const PRIMARY_GOALS = ["strength", "hypertrophy", "fat_loss", "general"] as const;
export const EXPERIENCE_LEVELS = ["beginner", "intermediate", "advanced"] as const;
export const EQUIPMENT_OPTIONS = ["full_gym", "home", "minimal"] as const;
export const REP_RANGE_STYLES = ["low", "moderate", "high", "mixed"] as const;
export const SEXES = ["male", "female", "other"] as const;
export const MUSCLE_GROUPS = [
  "chest",
  "back",
  "shoulders",
  "arms",
  "legs",
  "glutes",
  "core",
] as const;
export const TRAINING_QUALITIES = [
  "mobility",
  "flexibility",
  "endurance",
  "power",
  "balance",
  "conditioning",
] as const;
// The compound-lift movement patterns an athlete can ask the AI Coach to
// anchor a block on (UserPreferences.coreLifts). Optional and athlete-chosen
// — there is no default set forced when this is empty; see
// src/lib/coaching/methodology.ts's "KEY LIFTS" section.
export const CORE_LIFT_PATTERNS = [
  "squat",
  "hinge",
  "horizontal_push",
  "vertical_push",
  "horizontal_pull",
  "vertical_pull",
] as const;
// Common home-gym equipment, offered when equipment === "home".
export const HOME_EQUIPMENT = [
  "dumbbells",
  "barbell",
  "kettlebells",
  "resistance_bands",
  "pull_up_bar",
  "adjustable_bench",
  "squat_rack",
  "cable_machine",
  "dip_station",
  "medicine_ball",
  "jump_rope",
  "foam_roller",
] as const;

/** Human-readable labels for the option enums above. */
export const LABELS: Record<string, string> = {
  strength: "Strength",
  hypertrophy: "Muscle / hypertrophy",
  fat_loss: "Fat loss",
  general: "General fitness",
  beginner: "Beginner",
  intermediate: "Intermediate",
  advanced: "Advanced",
  full_gym: "Full gym",
  home: "Home gym",
  minimal: "Minimal / bodyweight",
  low: "Low (1–5)",
  moderate: "Moderate (6–12)",
  high: "High (12+)",
  mixed: "Mixed",
  male: "Male",
  female: "Female",
  other: "Other / prefer not to say",
  chest: "Chest",
  back: "Back",
  shoulders: "Shoulders",
  arms: "Arms",
  legs: "Legs",
  glutes: "Glutes",
  core: "Core",
  mobility: "Mobility",
  flexibility: "Flexibility",
  endurance: "Endurance",
  power: "Power / explosiveness",
  balance: "Balance / stability",
  conditioning: "Conditioning",
  dumbbells: "Dumbbells",
  barbell: "Barbell + plates",
  kettlebells: "Kettlebells",
  resistance_bands: "Resistance bands",
  pull_up_bar: "Pull-up bar",
  adjustable_bench: "Adjustable bench",
  squat_rack: "Squat rack",
  cable_machine: "Cable machine",
  dip_station: "Dip station",
  medicine_ball: "Medicine ball",
  jump_rope: "Jump rope",
  foam_roller: "Foam roller",
  squat: "Squat",
  hinge: "Hinge (deadlift)",
  horizontal_push: "Horizontal push (bench press)",
  vertical_push: "Vertical push (overhead press)",
  horizontal_pull: "Horizontal pull (row)",
  vertical_pull: "Vertical pull (pull-up / chin-up)",
  weights: "Weights",
  hiit: "HIIT",
  cardio: "Cardio",
  yoga: "Yoga",
  pilates: "Pilates",
  // "mobility" is already a key above (shared with TRAINING_QUALITIES) —
  // same label, so not redeclared here.
  plyometrics: "Plyometrics",
};

/** Validation for the sign-up wizard / preferences upsert. */
export const preferencesSchema = z.object({
  // Goals & experience
  primaryGoal: z.enum(PRIMARY_GOALS),
  experienceLevel: z.enum(EXPERIENCE_LEVELS),
  // Schedule & equipment
  daysPerWeek: z.number().int().min(1).max(7),
  sessionLengthMin: z.number().int().min(15).max(240),
  equipment: z.enum(EQUIPMENT_OPTIONS),
  homeEquipment: z.array(z.enum(HOME_EQUIPMENT)).max(HOME_EQUIPMENT.length).default([]),
  // Usual exercise types (docs/program-creation.md) — what KIND of session an
  // athlete does. Deliberately optional with no minimum: an athlete who
  // hasn't picked any must still be able to save the rest of their
  // preferences; the generator falls back to Weights when this is empty
  // (src/app/api/ai/route.ts's resolveTrainingTypes).
  trainingTypes: z.array(trainingTypeIdSchema).max(TRAINING_TYPE_IDS.length).default([]),
  // Focus & exercise preferences
  focusMuscleGroups: z.array(z.enum(MUSCLE_GROUPS)).max(MUSCLE_GROUPS.length).default([]),
  trainingQualities: z.array(z.enum(TRAINING_QUALITIES)).max(TRAINING_QUALITIES.length).default([]),
  improvementFocus: z.string().max(2000).optional().nullable(),
  preferredExercises: z.string().max(2000).optional().nullable(),
  // Closed-vocabulary pick list (LibraryExercise ids) — superseded
  // "avoidedExercises" free text, which the write path no longer accepts.
  avoidedExerciseIds: z.array(z.string()).default([]),
  coreLifts: z.array(z.enum(CORE_LIFT_PATTERNS)).max(CORE_LIFT_PATTERNS.length).default([]),
  repRangeStyle: z.enum(REP_RANGE_STYLES).optional().nullable(),
  // Health, injuries & constraints
  injuries: z.string().max(2000).optional().nullable(),
  pastInjuries: z.string().max(2000).optional().nullable(),
  healthConditions: z.string().max(2000).optional().nullable(),
  constraints: z.string().max(2000).optional().nullable(),
  sex: z.enum(SEXES).optional().nullable(),
  ageYears: z.number().int().min(13).max(100).optional().nullable(),
  bodyweightKg: z.number().min(20).max(400).optional().nullable(),
});

export type PreferencesInput = z.infer<typeof preferencesSchema>;

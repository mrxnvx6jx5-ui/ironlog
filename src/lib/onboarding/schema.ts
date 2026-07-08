import { z } from "zod";

export const PRIMARY_GOALS = ["strength", "hypertrophy", "fat_loss", "general"] as const;
export const EXPERIENCE_LEVELS = ["beginner", "intermediate", "advanced"] as const;
export const EQUIPMENT_OPTIONS = ["full_gym", "home", "minimal"] as const;
export const REP_RANGE_STYLES = ["low", "moderate", "high", "mixed"] as const;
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
  // Focus & exercise preferences
  focusMuscleGroups: z.array(z.enum(MUSCLE_GROUPS)).max(MUSCLE_GROUPS.length).default([]),
  trainingQualities: z.array(z.enum(TRAINING_QUALITIES)).max(TRAINING_QUALITIES.length).default([]),
  improvementFocus: z.string().max(2000).optional().nullable(),
  preferredExercises: z.string().max(2000).optional().nullable(),
  avoidedExercises: z.string().max(2000).optional().nullable(),
  repRangeStyle: z.enum(REP_RANGE_STYLES).optional().nullable(),
  // Health, injuries & constraints
  injuries: z.string().max(2000).optional().nullable(),
  pastInjuries: z.string().max(2000).optional().nullable(),
  healthConditions: z.string().max(2000).optional().nullable(),
  constraints: z.string().max(2000).optional().nullable(),
  ageYears: z.number().int().min(13).max(100).optional().nullable(),
  bodyweightKg: z.number().min(20).max(400).optional().nullable(),
});

export type PreferencesInput = z.infer<typeof preferencesSchema>;

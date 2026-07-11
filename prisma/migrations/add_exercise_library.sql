-- Exercise library: the closed vocabulary AI generation and user session-building
-- must select from. Adds LibraryExercise, links Exercise.libraryExerciseId, adds
-- GenerationLog.gaps, and seeds a curated starter catalogue.
--
--   npx prisma db execute --file prisma/migrations/add_exercise_library.sql

CREATE TABLE IF NOT EXISTS public."LibraryExercise" (
  "id"          text PRIMARY KEY,
  "name"        text NOT NULL UNIQUE,
  "category"    text,
  "muscleGroup" text,
  "equipment"   text,
  "isActive"    boolean NOT NULL DEFAULT true,
  "createdAt"   timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE public."Exercise"
  ADD COLUMN IF NOT EXISTS "libraryExerciseId" text;

DO $$ BEGIN
  ALTER TABLE public."Exercise"
    ADD CONSTRAINT "Exercise_libraryExerciseId_fkey"
    FOREIGN KEY ("libraryExerciseId") REFERENCES public."LibraryExercise"("id")
    ON UPDATE CASCADE ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE public."GenerationLog"
  ADD COLUMN IF NOT EXISTS "gaps" text[] NOT NULL DEFAULT '{}';

-- Curated starter catalogue. Idempotent on name.
INSERT INTO public."LibraryExercise" ("id", "name", "category", "muscleGroup", "equipment") VALUES
  (gen_random_uuid(), 'Back Squat', 'compound', 'quads', 'barbell'),
  (gen_random_uuid(), 'Front Squat', 'compound', 'quads', 'barbell'),
  (gen_random_uuid(), 'Barbell Bench Press', 'compound', 'chest', 'barbell'),
  (gen_random_uuid(), 'Incline Barbell Bench Press', 'compound', 'chest', 'barbell'),
  (gen_random_uuid(), 'Close-Grip Bench Press', 'compound', 'triceps', 'barbell'),
  (gen_random_uuid(), 'Conventional Deadlift', 'compound', 'hamstrings', 'barbell'),
  (gen_random_uuid(), 'Romanian Deadlift', 'compound', 'hamstrings', 'barbell'),
  (gen_random_uuid(), 'Sumo Deadlift', 'compound', 'hamstrings', 'barbell'),
  (gen_random_uuid(), 'Overhead Press', 'compound', 'shoulders', 'barbell'),
  (gen_random_uuid(), 'Push Press', 'compound', 'shoulders', 'barbell'),
  (gen_random_uuid(), 'Barbell Row', 'compound', 'back', 'barbell'),
  (gen_random_uuid(), 'Pendlay Row', 'compound', 'back', 'barbell'),
  (gen_random_uuid(), 'Barbell Hip Thrust', 'compound', 'glutes', 'barbell'),
  (gen_random_uuid(), 'Barbell Lunge', 'compound', 'quads', 'barbell'),
  (gen_random_uuid(), 'Power Clean', 'compound', 'full_body', 'barbell'),
  (gen_random_uuid(), 'Good Morning', 'accessory', 'hamstrings', 'barbell'),
  (gen_random_uuid(), 'Dumbbell Bench Press', 'compound', 'chest', 'dumbbell'),
  (gen_random_uuid(), 'Incline Dumbbell Press', 'compound', 'chest', 'dumbbell'),
  (gen_random_uuid(), 'Dumbbell Shoulder Press', 'compound', 'shoulders', 'dumbbell'),
  (gen_random_uuid(), 'Arnold Press', 'accessory', 'shoulders', 'dumbbell'),
  (gen_random_uuid(), 'Dumbbell Row', 'accessory', 'back', 'dumbbell'),
  (gen_random_uuid(), 'Dumbbell Romanian Deadlift', 'accessory', 'hamstrings', 'dumbbell'),
  (gen_random_uuid(), 'Bulgarian Split Squat', 'compound', 'quads', 'dumbbell'),
  (gen_random_uuid(), 'Dumbbell Lunge', 'compound', 'quads', 'dumbbell'),
  (gen_random_uuid(), 'Dumbbell Step-Up', 'accessory', 'quads', 'dumbbell'),
  (gen_random_uuid(), 'Goblet Squat', 'compound', 'quads', 'dumbbell'),
  (gen_random_uuid(), 'Dumbbell Lateral Raise', 'isolation', 'shoulders', 'dumbbell'),
  (gen_random_uuid(), 'Dumbbell Fly', 'isolation', 'chest', 'dumbbell'),
  (gen_random_uuid(), 'Dumbbell Curl', 'isolation', 'biceps', 'dumbbell'),
  (gen_random_uuid(), 'Hammer Curl', 'isolation', 'biceps', 'dumbbell'),
  (gen_random_uuid(), 'Dumbbell Pullover', 'accessory', 'back', 'dumbbell'),
  (gen_random_uuid(), 'Farmer''s Carry', 'accessory', 'full_body', 'dumbbell'),
  (gen_random_uuid(), 'Leg Press', 'compound', 'quads', 'machine'),
  (gen_random_uuid(), 'Hack Squat', 'compound', 'quads', 'machine'),
  (gen_random_uuid(), 'Leg Extension', 'isolation', 'quads', 'machine'),
  (gen_random_uuid(), 'Lying Leg Curl', 'isolation', 'hamstrings', 'machine'),
  (gen_random_uuid(), 'Seated Leg Curl', 'isolation', 'hamstrings', 'machine'),
  (gen_random_uuid(), 'Chest Press Machine', 'accessory', 'chest', 'machine'),
  (gen_random_uuid(), 'Pec Deck', 'isolation', 'chest', 'machine'),
  (gen_random_uuid(), 'Standing Calf Raise', 'isolation', 'calves', 'machine'),
  (gen_random_uuid(), 'Seated Calf Raise', 'isolation', 'calves', 'machine'),
  (gen_random_uuid(), 'Lat Pulldown', 'compound', 'back', 'cable'),
  (gen_random_uuid(), 'Seated Cable Row', 'compound', 'back', 'cable'),
  (gen_random_uuid(), 'Cable Fly', 'isolation', 'chest', 'cable'),
  (gen_random_uuid(), 'Triceps Pushdown', 'isolation', 'triceps', 'cable'),
  (gen_random_uuid(), 'Cable Curl', 'isolation', 'biceps', 'cable'),
  (gen_random_uuid(), 'Face Pull', 'accessory', 'shoulders', 'cable'),
  (gen_random_uuid(), 'Cable Lateral Raise', 'isolation', 'shoulders', 'cable'),
  (gen_random_uuid(), 'Cable Crunch', 'isolation', 'core', 'cable'),
  (gen_random_uuid(), 'Pull-up', 'compound', 'back', 'bodyweight'),
  (gen_random_uuid(), 'Chin-up', 'compound', 'back', 'bodyweight'),
  (gen_random_uuid(), 'Assisted Pull-up', 'compound', 'back', 'machine'),
  (gen_random_uuid(), 'Push-up', 'accessory', 'chest', 'bodyweight'),
  (gen_random_uuid(), 'Dip', 'compound', 'triceps', 'bodyweight'),
  (gen_random_uuid(), 'Bodyweight Squat', 'accessory', 'quads', 'bodyweight'),
  (gen_random_uuid(), 'Walking Lunge', 'accessory', 'quads', 'bodyweight'),
  (gen_random_uuid(), 'Pistol Squat', 'accessory', 'quads', 'bodyweight'),
  (gen_random_uuid(), 'Glute Bridge', 'accessory', 'glutes', 'bodyweight'),
  (gen_random_uuid(), 'Nordic Hamstring Curl', 'accessory', 'hamstrings', 'bodyweight'),
  (gen_random_uuid(), 'Back Extension', 'accessory', 'hamstrings', 'bodyweight'),
  (gen_random_uuid(), 'Plank', 'isolation', 'core', 'bodyweight'),
  (gen_random_uuid(), 'Hanging Leg Raise', 'isolation', 'core', 'bodyweight'),
  (gen_random_uuid(), 'Sit-up', 'isolation', 'core', 'bodyweight'),
  (gen_random_uuid(), 'EZ-Bar Curl', 'isolation', 'biceps', 'ez_bar'),
  (gen_random_uuid(), 'Skullcrusher', 'isolation', 'triceps', 'ez_bar'),
  (gen_random_uuid(), 'Kettlebell Swing', 'conditioning', 'glutes', 'kettlebell'),
  (gen_random_uuid(), 'Kettlebell Goblet Squat', 'compound', 'quads', 'kettlebell'),
  (gen_random_uuid(), 'Turkish Get-up', 'accessory', 'full_body', 'kettlebell'),
  (gen_random_uuid(), 'Kettlebell Clean and Press', 'compound', 'full_body', 'kettlebell'),
  (gen_random_uuid(), 'Band Pull-apart', 'accessory', 'shoulders', 'bands'),
  (gen_random_uuid(), 'Banded Good Morning', 'accessory', 'hamstrings', 'bands'),
  (gen_random_uuid(), 'Rowing Machine', 'conditioning', 'full_body', 'machine'),
  (gen_random_uuid(), 'Assault Bike', 'conditioning', 'full_body', 'machine'),
  (gen_random_uuid(), 'Box Jump', 'conditioning', 'quads', 'bodyweight'),
  (gen_random_uuid(), 'Burpee', 'conditioning', 'full_body', 'bodyweight'),
  (gen_random_uuid(), 'Mountain Climber', 'conditioning', 'full_body', 'bodyweight'),
  (gen_random_uuid(), 'Couch Stretch', 'mobility', 'quads', 'bodyweight'),
  (gen_random_uuid(), '90/90 Hip Rotation', 'mobility', 'glutes', 'bodyweight'),
  (gen_random_uuid(), 'Thoracic Rotation', 'mobility', 'back', 'bodyweight'),
  (gen_random_uuid(), 'World''s Greatest Stretch', 'mobility', 'full_body', 'bodyweight')
ON CONFLICT ("name") DO NOTHING;

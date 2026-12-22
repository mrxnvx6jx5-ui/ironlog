-- Generic, UI-driven replacements for two things that used to live outside
-- the database: a fixed "four key lifts" default baked into the coaching
-- prompt for every athlete (now an optional per-athlete pick, coreLifts),
-- and free-text "exercises to avoid" (now a closed-vocabulary pick list,
-- avoidedExerciseIds — LibraryExercise ids, enforced the same way the
-- generation prompt's own exercise catalogue already is).
--
-- The old "avoidedExercises" free-text column is left in place, unused by
-- the app from here on — not dropped, so no athlete's existing answer is
-- silently lost. Safe to retire properly once confirmed nothing still reads
-- it.
--
--   npx prisma db execute --file prisma/migrations/add_core_lifts_and_avoided_exercise_ids.sql

ALTER TABLE public."UserPreferences"
  ADD COLUMN IF NOT EXISTS "coreLifts" text[] NOT NULL DEFAULT '{}';

ALTER TABLE public."UserPreferences"
  ADD COLUMN IF NOT EXISTS "avoidedExerciseIds" text[] NOT NULL DEFAULT '{}';

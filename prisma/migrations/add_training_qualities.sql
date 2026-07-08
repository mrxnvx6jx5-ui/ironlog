-- Add training qualities (mobility, flexibility, endurance, ...) and a free-text
-- "what do you want to improve?" field to the onboarding preferences.
--
--   npx prisma db execute --file prisma/migrations/add_training_qualities.sql

ALTER TABLE public."UserPreferences"
  ADD COLUMN IF NOT EXISTS "trainingQualities" text[] NOT NULL DEFAULT '{}';

ALTER TABLE public."UserPreferences"
  ADD COLUMN IF NOT EXISTS "improvementFocus" text;

-- docs/program-creation.md Step 1 — "Usual exercise types" alongside the
-- existing "Sessions per week" (daysPerWeek) setting in Training preferences.
--
-- Additive and defaulted, so every existing athlete's row is unaffected
-- until they save new preferences (an empty array means "none saved yet" —
-- the New program screen falls back to preselecting Weights).
--
-- Apply by hand in the Supabase SQL editor — do not run `prisma migrate` or
-- `prisma db execute`. Rollback: add_training_types_rollback.sql.

ALTER TABLE public."UserPreferences"
  ADD COLUMN IF NOT EXISTS "trainingTypes" text[] NOT NULL DEFAULT '{}';

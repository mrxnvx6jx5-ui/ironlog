-- Rollback for add_training_types.sql.
--
-- Discards every athlete's "Usual exercise types" selection — anyone who
-- has saved one since this column was added loses it (they fall back to
-- preselecting Weights next time, same as before this column existed).
-- Nothing else is affected: this column is never read by generation or
-- logged history.
--
-- Apply by hand in the Supabase SQL editor — do not run `prisma migrate` or
-- `prisma db execute`.

ALTER TABLE public."UserPreferences"
  DROP COLUMN IF EXISTS "trainingTypes";

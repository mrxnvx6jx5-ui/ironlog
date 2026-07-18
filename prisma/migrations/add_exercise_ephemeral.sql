-- Mid-workout additions (e.g. a library exercise supersetted in) are flagged
-- ephemeral: their sets are still logged (the row exists for the SetLog FK and
-- for history), but they're excluded from the session template so they don't
-- recur in future workouts or the program.
--   npx prisma db execute --file prisma/migrations/add_exercise_ephemeral.sql
ALTER TABLE public."Exercise" ADD COLUMN IF NOT EXISTS "ephemeral" boolean NOT NULL DEFAULT false;

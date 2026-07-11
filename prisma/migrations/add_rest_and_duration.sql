-- Rest timing per exercise, and total session duration on the workout log.
--
--   npx prisma db execute --file prisma/migrations/add_rest_and_duration.sql

ALTER TABLE public."Exercise"
  ADD COLUMN IF NOT EXISTS "restSeconds" integer;

ALTER TABLE public."WorkoutLog"
  ADD COLUMN IF NOT EXISTS "durationSeconds" integer;

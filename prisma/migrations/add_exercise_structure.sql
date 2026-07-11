-- Session structure: exercise role (warmup/core/accessory), ramp-up warm-up
-- sets on the core lift, and superset/circuit grouping.
--
--   npx prisma db execute --file prisma/migrations/add_exercise_structure.sql

ALTER TABLE public."Exercise" ADD COLUMN IF NOT EXISTS "role" text NOT NULL DEFAULT 'accessory';
ALTER TABLE public."Exercise" ADD COLUMN IF NOT EXISTS "warmupSets" integer NOT NULL DEFAULT 0;
ALTER TABLE public."Exercise" ADD COLUMN IF NOT EXISTS "supersetGroup" text;

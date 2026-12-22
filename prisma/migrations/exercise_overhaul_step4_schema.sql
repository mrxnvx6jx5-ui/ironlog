-- Exercise overhaul Step 4 Part B item 5 (docs/exercise-overhaul.md):
-- exercise_animation only. Does NOT touch "LibraryExercise" or any other
-- existing table — purely additive, per the step's own scope note
-- ("Additive changes only").
--
-- One row per LibraryExercise ("exerciseId" UNIQUE): the apply script
-- (scripts/apply-animation-map.ts) upserts on this column, so a re-run
-- after Step 4's own CSV gets hand-edited replaces a row rather than
-- duplicating it.
--
-- Naming note: same convention as every other migration here — the doc's
-- "exercise_animation" (snake_case prose) is "ExerciseAnimation" here
-- (PascalCase table, camelCase columns). NOT the same thing as
-- src/components/ExerciseAnimation.tsx — see that model's own comment in
-- prisma/schema.prisma.
--
--   npx prisma db execute --file prisma/migrations/exercise_overhaul_step4_schema.sql
-- Rollback: prisma/migrations/exercise_overhaul_step4_schema_rollback.sql

BEGIN;

CREATE TABLE IF NOT EXISTS "ExerciseAnimation" (
  "id"         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "exerciseId" text NOT NULL UNIQUE REFERENCES "LibraryExercise" ("id"),
  "artSource"  text NOT NULL,
  "artSlug"    text NOT NULL,
  "frameCount" integer NOT NULL,
  "mappedAt"   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "ExerciseAnimation_artSource_check" CHECK ("artSource" IN ('workout-guide', 'everkinetic'))
);

ALTER TABLE "ExerciseAnimation" ENABLE ROW LEVEL SECURITY;
-- No policies — service-role client only, same pattern as ExerciseContent
-- and every other admin-only table (see enable_rls_all_tables.sql).

COMMIT;

-- Exercise overhaul Step 2 (docs/exercise-overhaul.md): exercise_content only.
-- Purely additive — a brand-new table. Does NOT touch "LibraryExercise" or
-- any other existing table, per the step's own scope note ("Only the new
-- exercise_content table is written in this step").
--
-- One row per LibraryExercise ("exerciseId" UNIQUE): scripts/rewrite-
-- descriptions.ts upserts on this column, so a re-run after a partial
-- failure replaces that exercise's row rather than duplicating it.
--
-- Naming note: same convention as exercise_overhaul_step1_schema.sql —
-- docs/exercise-overhaul.md's prose uses snake_case (exercise_id,
-- common_mistake, generated_at); this migration uses camelCase/PascalCase
-- to match every other table/column in this schema.
--
--   npx prisma db execute --file prisma/migrations/exercise_overhaul_step2_content.sql
-- Rollback: prisma/migrations/exercise_overhaul_step2_content_rollback.sql

BEGIN;

CREATE TABLE IF NOT EXISTS "ExerciseContent" (
  "id"            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "exerciseId"    text NOT NULL UNIQUE REFERENCES "LibraryExercise" ("id"),
  "cues"          jsonb NOT NULL,
  "commonMistake" text NOT NULL,
  "model"         text NOT NULL,
  "generatedAt"   timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE "ExerciseContent" ENABLE ROW LEVEL SECURITY;
-- No policies — service-role client only, same pattern as ExerciseMergeAudit
-- and every other admin-only table (see enable_rls_all_tables.sql).

COMMIT;

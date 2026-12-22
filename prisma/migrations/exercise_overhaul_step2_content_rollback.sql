-- Rollback for prisma/migrations/exercise_overhaul_step2_content.sql.
-- Drops "ExerciseContent" only — never touches "LibraryExercise" or any
-- other table. Safe at any point: this table is a cache of LLM-generated
-- content with a reproducible source (data/rewrites.json plus a re-run of
-- scripts/rewrite-descriptions.ts), not history — ground rule 1 (no history
-- row is ever deleted) does not apply to it.
--
--   npx prisma db execute --file prisma/migrations/exercise_overhaul_step2_content_rollback.sql

BEGIN;

DROP TABLE IF EXISTS "ExerciseContent";

COMMIT;

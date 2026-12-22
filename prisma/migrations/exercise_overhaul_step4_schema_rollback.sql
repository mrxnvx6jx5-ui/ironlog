-- Rollback for prisma/migrations/exercise_overhaul_step4_schema.sql.
-- Drops "ExerciseAnimation" only — never touches "LibraryExercise" or any
-- other table. Safe at any point: this table is a derived mapping with a
-- reproducible source (docs/animation-map.csv plus a re-run of
-- scripts/apply-animation-map.ts), not history — ground rule 1 (no history
-- row is ever deleted) does not apply to it.
--
--   npx prisma db execute --file prisma/migrations/exercise_overhaul_step4_schema_rollback.sql

BEGIN;

DROP TABLE IF EXISTS "ExerciseAnimation";

COMMIT;

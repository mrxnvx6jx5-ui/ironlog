-- Rollback for prisma/migrations/exercise_overhaul_step1_schema.sql.
-- Undoes the schema change ONLY. Safe to run any time before Part C writes
-- data into these columns — at that point every row's isArchived is still
-- false and source/sourceId/legacy_* are still NULL on every row, so
-- nothing is lost by dropping them.
--
-- Do NOT run this after Part C has run: it would silently discard the
-- legacy_*/source/sourceId values Part C depends on to ever reverse
-- itself, and exercise_merge_audit is this project's only record of which
-- rows were merged (ground rule 4) — dropping it loses that permanently.
-- Part C's own rollback (Step 1 item 15) is the only safe way back once
-- Part C has run.
--
--   npx prisma db execute --file prisma/migrations/exercise_overhaul_step1_schema_rollback.sql

BEGIN;

DROP TABLE IF EXISTS "ExerciseMergeAudit";

ALTER TABLE "LibraryExercise" DROP CONSTRAINT IF EXISTS "LibraryExercise_source_check";
-- Dropping a column drops any index/constraint defined on it, so the
-- sourceId unique index goes with "sourceId" below without a separate DROP.

ALTER TABLE "LibraryExercise"
  DROP COLUMN IF EXISTS "source",
  DROP COLUMN IF EXISTS "sourceId",
  DROP COLUMN IF EXISTS "isArchived",
  DROP COLUMN IF EXISTS "legacyName",
  DROP COLUMN IF EXISTS "legacyDescription",
  DROP COLUMN IF EXISTS "legacyVideoUrl",
  DROP COLUMN IF EXISTS "force",
  DROP COLUMN IF EXISTS "level",
  DROP COLUMN IF EXISTS "mechanic",
  DROP COLUMN IF EXISTS "primaryMuscles",
  DROP COLUMN IF EXISTS "secondaryMuscles",
  DROP COLUMN IF EXISTS "images";

COMMIT;

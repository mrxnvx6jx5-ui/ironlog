-- Exercise overhaul Step 1, Part B (docs/exercise-overhaul.md): schema only.
-- Purely additive — no existing row is touched beyond columns taking their
-- default value. Part C (a separate, later run, shown and dry-run first per
-- ground rule 9) is what actually updates/merges/archives rows.
--
-- Naming note: docs/exercise-overhaul.md's prose uses snake_case
-- (source_id, is_archived, legacy_video_id, primary_muscles, ...) — this
-- migration uses camelCase/PascalCase instead, to match every other column
-- and table in this schema (libraryExerciseId, isActive, createdAt,
-- MalvernFcRule, ...). Same fields, project's existing casing convention.
--
-- "legacy_video_id" is named legacyVideoUrl here: LibraryExercise.videoUrl
-- already stores a full URL, not a bare id, so the legacy copy preserves
-- that shape rather than inventing an id that was never there.
--
-- "force, level, mechanic, equipment, primary_muscles, secondary_muscles,
-- instructions, category, images" (the GitHub fields) — only force, level,
-- mechanic, primaryMuscles, secondaryMuscles and images are NEW columns
-- here. equipment/instructions/category already exist on LibraryExercise;
-- Part C's in-place "become" update (item 8) overwrites THOSE columns with
-- the GitHub exercise's values rather than creating parallel duplicates,
-- after copying the old value into legacy_* first (ground rule 5).
--
--   npx prisma db execute --file prisma/migrations/exercise_overhaul_step1_schema.sql
-- Rollback: prisma/migrations/exercise_overhaul_step1_schema_rollback.sql
-- (undoes this file only — schema, not any Part C data change).

BEGIN;

ALTER TABLE "LibraryExercise"
  ADD COLUMN IF NOT EXISTS "source"            text,
  ADD COLUMN IF NOT EXISTS "sourceId"          text,
  ADD COLUMN IF NOT EXISTS "isArchived"        boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "legacyName"        text,
  ADD COLUMN IF NOT EXISTS "legacyDescription" text,
  ADD COLUMN IF NOT EXISTS "legacyVideoUrl"    text,
  ADD COLUMN IF NOT EXISTS "force"             text,
  ADD COLUMN IF NOT EXISTS "level"             text,
  ADD COLUMN IF NOT EXISTS "mechanic"          text,
  ADD COLUMN IF NOT EXISTS "primaryMuscles"    text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS "secondaryMuscles"  text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS "images"            text[] NOT NULL DEFAULT '{}';

-- NULL passes a Postgres CHECK automatically, so every existing row (source
-- IS NULL until Part C classifies it) is unaffected by adding this now.
ALTER TABLE "LibraryExercise"
  ADD CONSTRAINT "LibraryExercise_source_check"
  CHECK ("source" IS NULL OR "source" IN ('github', 'legacy', 'custom'));

-- Nullable + unique: a Postgres unique index allows any number of NULLs, so
-- every not-yet-matched row can stay NULL here without conflicting with
-- every OTHER not-yet-matched row.
CREATE UNIQUE INDEX IF NOT EXISTS "LibraryExercise_sourceId_key" ON "LibraryExercise" ("sourceId");

-- Ground rule 4: every history-row repoint from a merge is recorded here so
-- it's reversible. Generic on purpose (tableName/rowId, not hardcoded to
-- Exercise) — Step 1 Part C only ever repoints Exercise.libraryExerciseId,
-- but nothing here assumes that's the only table a future step might repoint.
CREATE TABLE IF NOT EXISTS "ExerciseMergeAudit" (
  "id"            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tableName"     text NOT NULL,
  "rowId"         text NOT NULL,
  "oldExerciseId" text NOT NULL REFERENCES "LibraryExercise" ("id"),
  "newExerciseId" text NOT NULL REFERENCES "LibraryExercise" ("id"),
  "mergedAt"      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "ExerciseMergeAudit_oldExerciseId_idx" ON "ExerciseMergeAudit" ("oldExerciseId");
CREATE INDEX IF NOT EXISTS "ExerciseMergeAudit_newExerciseId_idx" ON "ExerciseMergeAudit" ("newExerciseId");

ALTER TABLE "ExerciseMergeAudit" ENABLE ROW LEVEL SECURITY;
-- No policies — service-role client only, same pattern as every other
-- admin-only table (see enable_rls_all_tables.sql, MalvernFcRule).

COMMIT;

-- Per-side exercises: give "each side" its own column, and move existing
-- programs onto it.
--
-- add_timed_exercises.sql moved time out of the reps string and, because
-- rewriting reps to '1' would have destroyed it, parked the trailing qualifier
-- ("each side", "/leg", "per arm") in notes. Nothing ever acted on it. A
-- prescription of "30s each side" is TWO efforts of thirty seconds, and it was
-- logging as one — so one side was recorded from memory, or not at all.
--
-- This adds the column, converts every programmed exercise whose prescription
-- says per side, and gives SetLog somewhere to record which side each effort
-- was. The prescription is copied to each side WHOLE, not divided: a per-side
-- 3 x 30s is six thirty-second efforts, not six fifteen-second ones. Nothing
-- about sets, duration, load or rest changes — only how many records the work
-- is logged as.
--
-- Run over the DIRECT Supabase connection (port 5432), not the pooler.
--
-- Scope note: Exercise rows only. Historical SetLog rows are deliberately left
-- alone, on the same reasoning add_timed_exercises.sql used — a set logged
-- before the app knew about sides is honestly of unknown side, and splitting
-- one old record into a left and a right would invent an effort the athlete
-- never recorded. They keep side = NULL.

BEGIN;

ALTER TABLE "Exercise" ADD COLUMN IF NOT EXISTS "perSide" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "SetLog"   ADD COLUMN IF NOT EXISTS "side"    TEXT;

-- Only "L" or "R" ever reach this column; anything else is a bug upstream.
ALTER TABLE "SetLog" DROP CONSTRAINT IF EXISTS "SetLog_side_check";
ALTER TABLE "SetLog" ADD CONSTRAINT "SetLog_side_check"
  CHECK ("side" IS NULL OR "side" IN ('L', 'R'));

-- Mirrors isPerSideText() in src/lib/workout/duration.ts.
--
-- Two sources, because the qualifier lives in two places: rows the timed
-- migration touched carry it in notes (reps became '1'), while anything entered
-- since — freestyle, a hand-edited program — still has it in reps.
--
-- The notes test matches a WHOLE '·'-separated segment, which is the shape both
-- that migration and the generator write. Searching notes loosely for "side"
-- would turn every side plank into a two-sided movement, and a coaching note
-- reading "keep the left side down" with it.
UPDATE "Exercise" e
SET "perSide" = true
WHERE e."durationSeconds" IS NOT NULL      -- timed work only, same scope as the app
  AND e."perSide" = false
  AND (
    lower(e."reps") ~ '(each|per|every)\s*(side|leg|arm|hand|hip|shoulder)s?\M'
    OR lower(e."reps") ~ '/\s*(side|leg|arm)s?\M'
    OR EXISTS (
      SELECT 1
      FROM unnest(string_to_array(lower(COALESCE(e."notes", '')), '·')) AS segment
      WHERE btrim(segment) ~ '^((each|per|every)\s+)?(side|leg|arm|hand|hip|shoulder)s?$'
    )
  );

COMMIT;

-- Check what moved:
--   SELECT name, sets, reps, "durationSeconds", "perSide", notes
--   FROM "Exercise" WHERE "perSide" = true ORDER BY name;

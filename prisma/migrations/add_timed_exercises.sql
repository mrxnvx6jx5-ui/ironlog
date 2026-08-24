-- Timed exercises: give time its own column, and move existing programs onto it.
--
-- Time used to be smuggled into the reps string ("30s", "1 min"), where
-- parseInt read it as a rep count — a 30-second plank logged as thirty reps.
-- This adds the column and converts every programmed exercise that was really
-- a duration, so nobody has to re-enter a program by hand.
--
-- Run over the DIRECT Supabase connection (port 5432), not the pooler.
--
-- Scope note: Exercise rows only. Historical SetLog rows are deliberately left
-- alone — rewriting logged history would change what an athlete actually did,
-- and the reps they were recorded with is the honest record of how the app
-- behaved at the time.

BEGIN;

ALTER TABLE "Exercise" ADD COLUMN IF NOT EXISTS "durationSeconds" INTEGER;
ALTER TABLE "SetLog"   ADD COLUMN IF NOT EXISTS "durationSeconds" INTEGER;

-- Mirrors parseDuration() in src/lib/workout/duration.ts. Conservative on
-- purpose: a bare number stays reps. Only an explicit unit or a clock format
-- counts as time, so "30" is thirty reps and "30s" is thirty seconds.
WITH parsed AS (
  SELECT
    e.id,
    lower(btrim(e."reps")) AS whole
  FROM "Exercise" e
  WHERE e."durationSeconds" IS NULL
),
shaped AS (
  SELECT
    id,
    whole,
    -- The leading number: the lead value of a range, or the only value.
    substring(whole from '^([0-9]+(?:\.[0-9]+)?)')::numeric AS value,
    -- The unit, taken from the END of the string. In a range people write it
    -- once, on the trailing value ("30-45s"), so reading the lead alone would
    -- throw the unit away and leave the exercise counted in reps.
    substring(whole from '([a-z]+)\s*$') AS unit,
    -- Gate on the whole string's shape, so "3x30s" isn't read as 3 seconds.
    whole ~ '^[0-9]+(\.[0-9]+)?\s*[a-z]*(\s*[-–—]\s*[0-9]+(\.[0-9]+)?\s*[a-z]*)?$' AS well_formed
  FROM parsed
),
computed AS (
  SELECT
    id,
    CASE
      -- "1:30" / "0:45"
      WHEN whole ~ '^[0-9]{1,2}:[0-5][0-9]$'
        THEN split_part(whole, ':', 1)::int * 60 + split_part(whole, ':', 2)::int
      WHEN well_formed AND value IS NOT NULL
           AND unit IN ('s', 'sec', 'secs', 'second', 'seconds')
        THEN round(value)::int
      WHEN well_formed AND value IS NOT NULL
           AND unit IN ('m', 'min', 'mins', 'minute', 'minutes')
        THEN round(value * 60)::int
      ELSE NULL
    END AS seconds
  FROM shaped
)
UPDATE "Exercise" e
SET
  "durationSeconds" = LEAST(c.seconds, 3600),
  -- One effort per set. Keeping reps NOT NULL means every existing reader
  -- keeps working; only the readers that care about time look further.
  "reps" = '1'
FROM computed c
WHERE e.id = c.id
  AND c.seconds IS NOT NULL
  AND c.seconds > 0;

COMMIT;

-- What moved, for the record:
--   SELECT name, sets, reps, "durationSeconds"
--   FROM "Exercise" WHERE "durationSeconds" IS NOT NULL ORDER BY name;

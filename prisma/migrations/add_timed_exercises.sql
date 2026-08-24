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

-- Mirrors parseDuration() in src/lib/workout/duration.ts.
--
-- The unit is read from immediately AFTER the number, not from the end of the
-- string. That adjacency is what makes "12s each side" work: reading the end
-- gives unit "side" and the row is left as reps. It is also what keeps the
-- parse conservative — "12 each side" has no unit adjacent to the number and
-- stays twelve reps a side, and "3x30s" has an adjacent "x" rather than a
-- time unit, so neither is converted.
WITH parsed AS (
  SELECT e.id, e."notes", lower(btrim(e."reps")) AS whole
  FROM "Exercise" e
  WHERE e."durationSeconds" IS NULL
),
shaped AS (
  SELECT
    id,
    "notes",
    whole,
    substring(whole from '^([0-9]+\.?[0-9]*)')::numeric AS value,
    -- The unit sitting against the number.
    substring(whole from '^[0-9]+\.?[0-9]*\s*([a-z]*)') AS lead_unit,
    -- A range writes the unit once, on the trailing value ("30-45s").
    substring(whole from '^[0-9]+\.?[0-9]*\s*[-–—]\s*[0-9]+\.?[0-9]*\s*([a-z]+)') AS range_unit,
    -- Whatever instruction trails the prescription ("each side", "/leg").
    -- Rewriting reps to '1' would destroy it, and "12s each side" is twice the
    -- work of "12s", so it is kept and moved into notes below.
    btrim(
      regexp_replace(
        whole,
        '^[0-9]+\.?[0-9]*\s*[a-z]*(\s*[-–—]\s*[0-9]+\.?[0-9]*\s*[a-z]*)?',
        ''
      ),
      ' /·,-'
    ) AS qualifier
  FROM parsed
),
computed AS (
  SELECT
    id,
    "notes",
    qualifier,
    CASE
      WHEN COALESCE(NULLIF(lead_unit, ''), COALESCE(range_unit, ''))
             IN ('s', 'sec', 'secs', 'second', 'seconds')
        THEN round(value)::int
      WHEN COALESCE(NULLIF(lead_unit, ''), COALESCE(range_unit, ''))
             IN ('m', 'min', 'mins', 'minute', 'minutes')
        THEN round(value * 60)::int
      -- "1:30" / "0:45"
      WHEN whole ~ '^[0-9]{1,2}:[0-5][0-9]$'
        THEN split_part(whole, ':', 1)::int * 60 + split_part(whole, ':', 2)::int
      ELSE NULL
    END AS seconds
  FROM shaped
)
UPDATE "Exercise" e
SET
  "durationSeconds" = LEAST(c.seconds, 3600),
  -- One effort per set. Keeping reps NOT NULL means every existing reader
  -- keeps working; only the readers that care about time look further.
  "reps" = '1',
  -- Carry the qualifier across so the instruction survives the rewrite.
  "notes" = CASE
    WHEN c.qualifier <> ''
         AND (e."notes" IS NULL OR position(c.qualifier in lower(e."notes")) = 0)
      THEN btrim(COALESCE(e."notes" || ' · ', '') || c.qualifier)
    ELSE e."notes"
  END
FROM computed c
WHERE e.id = c.id
  AND c.seconds IS NOT NULL
  AND c.seconds > 0;

COMMIT;

-- What moved, for the record:
--   SELECT name, sets, reps, "durationSeconds", notes
--   FROM "Exercise" WHERE "durationSeconds" IS NOT NULL ORDER BY name;

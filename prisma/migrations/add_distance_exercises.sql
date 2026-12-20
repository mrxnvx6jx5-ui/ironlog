-- Distance-based exercises: give distance its own column, fix the unit
-- collision that caused it, and correct the one row it already corrupted.
--
-- add_timed_exercises.sql parsed a bare "m" suffix as MINUTES ("m", "min",
-- "mins", "minute", "minutes" were all one unit set). That's right for
-- "minutes" but "m" is also the standard abbreviation for METRES, and this app
-- had nowhere to put a distance prescription — so "20m" (20 metres, a normal
-- suitcase-carry distance) parsed as 20 minutes and was written to
-- "durationSeconds" as 1200. A 20-minute suitcase carry is absurd; a 20-metre
-- one is exactly what the exercise is.
--
-- This migration:
--   1. Adds "distanceMeters" to Exercise and SetLog (mirrors durationSeconds).
--   2. Fixes the one Exercise row this is known to have corrupted: Hamish's
--      Suitcase Carry, which ended up at durationSeconds = 1200 (1200 / 60 =
--      20 — the smoking gun). Moved to distanceMeters = 20, durationSeconds
--      cleared. There is no other row in the table matching '%carry%' or any
--      other movement name that plausibly hid a distance prescription, so
--      this is a targeted fix, not a heuristic sweep — guessing that some
--      OTHER round-minutes duration is secretly a mis-parsed distance would
--      silently break exercises that really are timed (a 20-minute row, a
--      5-minute plank hold).
--   3. Going forward, parseDuration() in src/lib/workout/duration.ts no
--      longer treats bare "m" as minutes (only "min"/"mins"/"minute"/
--      "minutes" do) — see that file and the new src/lib/workout/distance.ts,
--      which reads "m"/"metres"/"meters" and "km"/"kilometres"/"kilometers" as
--      distance. Change the code and this migration's reasoning together if
--      that unit list ever moves again.
--
-- Run over the DIRECT Supabase connection (port 5432), not the pooler.

BEGIN;

ALTER TABLE "Exercise" ADD COLUMN IF NOT EXISTS "distanceMeters" DOUBLE PRECISION;
ALTER TABLE "SetLog"   ADD COLUMN IF NOT EXISTS "distanceMeters" DOUBLE PRECISION;

-- The known corruption: a 20-metre carry that was stored as a 1200-second
-- (20-minute) hold. Scoped to this exact row by id, not by name or value,
-- so a re-run — or a future row that happens to also be 1200s — is never
-- touched by accident.
UPDATE "Exercise"
SET "distanceMeters" = 20,
    "durationSeconds" = NULL
WHERE id = '9dc53ce0-043a-49c0-90d6-18d032b2f47a'
  AND name = 'Suitcase Carry'
  AND "durationSeconds" = 1200
  AND "distanceMeters" IS NULL;

COMMIT;

-- Check what moved:
--   SELECT id, name, sets, reps, "durationSeconds", "distanceMeters", "perSide", notes
--   FROM "Exercise" WHERE "distanceMeters" IS NOT NULL ORDER BY name;

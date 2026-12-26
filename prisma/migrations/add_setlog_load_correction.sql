-- docs/edit-history-weights.md — lets a logged weight be corrected without
-- losing the original value.
--
-- All three columns are nullable and additive; every existing SetLog row is
-- untouched by this migration (all three come back NULL — "never corrected,
-- never confirmed"), and no other table or column is touched.
--
--   originalLoad    the value first logged. Set once, on the FIRST
--                    correction only — a later correction must not
--                    overwrite it (enforced in application code, not here).
--   loadCorrectedAt  when `load` was last corrected.
--   loadConfirmedAt  when the athlete said a flagged `load` was right.
--
-- Do NOT run `prisma migrate` or `prisma db execute` for this — per
-- docs/edit-history-weights.md, apply this by hand in the Supabase SQL
-- editor. Rollback: add_setlog_load_correction_rollback.sql (discards any
-- correction history recorded since this ran — see that file's own
-- warning before using it).

BEGIN;

ALTER TABLE "SetLog" ADD COLUMN IF NOT EXISTS "originalLoad"    DOUBLE PRECISION;
ALTER TABLE "SetLog" ADD COLUMN IF NOT EXISTS "loadCorrectedAt" TIMESTAMPTZ;
ALTER TABLE "SetLog" ADD COLUMN IF NOT EXISTS "loadConfirmedAt" TIMESTAMPTZ;

COMMIT;

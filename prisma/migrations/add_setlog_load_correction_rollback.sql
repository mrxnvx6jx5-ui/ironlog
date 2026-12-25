-- Rollback for add_setlog_load_correction.sql.
--
-- *** WARNING: this is destructive. ***
-- DROPping these columns permanently discards every correction recorded so
-- far: `originalLoad` (the only record of what a corrected set was first
-- logged as) and the `loadCorrectedAt`/`loadConfirmedAt` timestamps. Once
-- this runs, a corrected set's original value cannot be recovered — `load`
-- will keep its current (corrected) value, with no way to tell it was ever
-- wrong in the first place.
--
-- Only run this if you're certain no correction you want to keep has been
-- made yet, or you have a separate backup of these three columns.
--
-- Apply by hand in the Supabase SQL editor, same as the migration itself —
-- do not run `prisma migrate` or `prisma db execute`.

BEGIN;

ALTER TABLE "SetLog" DROP COLUMN IF EXISTS "originalLoad";
ALTER TABLE "SetLog" DROP COLUMN IF EXISTS "loadCorrectedAt";
ALTER TABLE "SetLog" DROP COLUMN IF EXISTS "loadConfirmedAt";

COMMIT;

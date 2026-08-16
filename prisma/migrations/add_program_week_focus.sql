-- Explicit per-week focus, declared by the generator rather than inferred from
-- the progression prose.
--
-- Nullable and un-backfilled by design. Programs accepted before this shipped
-- have no declared focus, and the read path falls back to parsing their
-- progression text — so this migration changes nothing for a running block and
-- new blocks get an authoritative value.
ALTER TABLE "Program" ADD COLUMN IF NOT EXISTS "weekFocus" jsonb;

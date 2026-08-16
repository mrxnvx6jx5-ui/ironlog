-- Warm-up sets become recordable.
--
-- Defaults false, so every existing row stays a working set and no historical
-- total, PB or adherence figure moves. Only sessions logged after this can
-- carry warm-ups.
ALTER TABLE "SetLog" ADD COLUMN IF NOT EXISTS "warmup" boolean NOT NULL DEFAULT false;

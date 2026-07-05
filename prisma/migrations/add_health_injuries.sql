-- Run this in the Supabase SQL editor, or via:
--   npx prisma db execute --file prisma/migrations/add_health_injuries.sql
--
-- Adds finer-grained health/injury capture to training preferences. The
-- existing "injuries" column now represents current/present injuries.

ALTER TABLE "UserPreferences"
  ADD COLUMN IF NOT EXISTS "pastInjuries"     TEXT,
  ADD COLUMN IF NOT EXISTS "healthConditions" TEXT;

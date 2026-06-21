-- Run this in the Supabase SQL editor (Dashboard → SQL editor)

-- Add archive/completion fields to Program
ALTER TABLE "Program"
  ADD COLUMN IF NOT EXISTS "isArchived" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "completedAt" TIMESTAMPTZ;

-- Fix WorkoutLog → Session FK to cascade on delete
-- (required for hard-delete to work cleanly)
ALTER TABLE "WorkoutLog"
  DROP CONSTRAINT IF EXISTS "WorkoutLog_sessionId_fkey",
  ADD CONSTRAINT "WorkoutLog_sessionId_fkey"
    FOREIGN KEY ("sessionId") REFERENCES "Session"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

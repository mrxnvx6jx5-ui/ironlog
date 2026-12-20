-- WorkoutSection.sessionId had no index, unlike every sibling foreign key
-- (Exercise.sessionId, WorkoutLog.sessionId, ScheduledSession.sessionId).
-- Postgres does not index a foreign key for you, and this one is joined on
-- every GET /api/sessions/[id] — every workout opened.
--
-- Run over the DIRECT Supabase connection (port 5432), not the pooler.

CREATE INDEX IF NOT EXISTS "WorkoutSection_sessionId_idx" ON "WorkoutSection"("sessionId");

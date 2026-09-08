-- Index the foreign keys the app actually reads through.
--
-- Postgres creates an index for a primary key and for a unique constraint, but
-- NOT for a foreign key. Every join in this app therefore ran as a sequential
-- scan on the child table: history joins SetLog by workoutLogId, personal bests
-- join it by exerciseId, the logger loads Exercise by sessionId, the calendar
-- reads WorkoutLog by userId. At a thousand rows that is invisible; SetLog
-- gains a row for every set of every session, so it is the one that will hurt
-- first, and an index added before it hurts costs nothing to add.
--
-- Mirrors the @@index declarations in prisma/schema.prisma — keep the two in
-- step. IF NOT EXISTS so this is safe to run more than once; the tables are
-- small enough that these build instantly, so no CONCURRENTLY.

CREATE INDEX IF NOT EXISTS "Program_userId_idx" ON public."Program" ("userId");
CREATE INDEX IF NOT EXISTS "Session_programId_idx" ON public."Session" ("programId");
CREATE INDEX IF NOT EXISTS "Exercise_sessionId_idx" ON public."Exercise" ("sessionId");
CREATE INDEX IF NOT EXISTS "WorkoutLog_userId_date_idx" ON public."WorkoutLog" ("userId", "date");
CREATE INDEX IF NOT EXISTS "WorkoutLog_sessionId_idx" ON public."WorkoutLog" ("sessionId");
CREATE INDEX IF NOT EXISTS "SetLog_workoutLogId_idx" ON public."SetLog" ("workoutLogId");
CREATE INDEX IF NOT EXISTS "SetLog_exerciseId_idx" ON public."SetLog" ("exerciseId");
CREATE INDEX IF NOT EXISTS "TrainingFeedback_userId_idx" ON public."TrainingFeedback" ("userId");
CREATE INDEX IF NOT EXISTS "TrainingFeedback_workoutLogId_idx" ON public."TrainingFeedback" ("workoutLogId");
CREATE INDEX IF NOT EXISTS "GenerationLog_userId_idx" ON public."GenerationLog" ("userId");

ANALYZE public."SetLog";
ANALYZE public."WorkoutLog";
ANALYZE public."Exercise";

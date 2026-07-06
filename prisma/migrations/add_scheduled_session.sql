-- Run in the Supabase SQL editor, or:
--   npx prisma db execute --file prisma/migrations/add_scheduled_session.sql
--
-- Plans a program session for a specific calendar day (no recurrence).

CREATE TABLE IF NOT EXISTS "ScheduledSession" (
  "id"        TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "userId"    TEXT NOT NULL,
  "sessionId" TEXT NOT NULL,
  "date"      DATE NOT NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT "ScheduledSession_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ScheduledSession_sessionId_fkey"
    FOREIGN KEY ("sessionId") REFERENCES "Session"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "ScheduledSession_userId_date_idx"
  ON "ScheduledSession" ("userId", "date");

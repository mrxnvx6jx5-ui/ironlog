-- Run in the Supabase SQL editor, or (over the DIRECT 5432 connection, not the
-- pooler):
--   npx prisma db execute --file prisma/migrations/add_session_progress.sql
--
-- Crash-safe workout logging.
--
-- Until now a session existed only in React state until the athlete pressed
-- Finish, at which point the whole thing was POSTed to /api/sessions/log. A
-- closed tab, a flat battery or an accidental Back lost every set logged that
-- session. SessionProgress is the checkpoint: one row per (athlete, session),
-- rewritten each time an exercise or a section is completed, and DELETEd as
-- soon as the real WorkoutLog is written.
--
-- It is intentionally NOT a partial WorkoutLog. Volume, PBs, adherence and
-- last-set prefill all read WorkoutLog/SetLog unconditionally, so a
-- half-finished log there would count as training that never happened. Keeping
-- the draft in its own table means no history reader has to learn about it.
--
-- ON DELETE CASCADE on both keys: a deleted athlete or a deleted/regenerated
-- session takes its abandoned drafts with it.

CREATE TABLE IF NOT EXISTS "SessionProgress" (
  "id"              TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "userId"          TEXT NOT NULL,
  "sessionId"       TEXT NOT NULL,
  "state"           JSONB NOT NULL,
  "durationSeconds" INTEGER NOT NULL DEFAULT 0,
  "createdAt"       TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updatedAt"       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT "SessionProgress_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "SessionProgress_sessionId_fkey"
    FOREIGN KEY ("sessionId") REFERENCES "Session"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- One draft per athlete per session. The route upserts on this constraint, so
-- repeated checkpoints overwrite rather than accumulate.
CREATE UNIQUE INDEX IF NOT EXISTS "SessionProgress_userId_sessionId_key"
  ON "SessionProgress" ("userId", "sessionId");

-- Supports "the athlete's most recent draft first" without a sort over the
-- whole table.
CREATE INDEX IF NOT EXISTS "SessionProgress_userId_updatedAt_idx"
  ON "SessionProgress" ("userId", "updatedAt");

-- Same posture as every other table (see enable_rls_all_tables.sql): RLS on,
-- no policies. The service-role client used by the route layer has BYPASSRLS;
-- the public anon key gets nothing. Authorisation is enforced in
-- /api/sessions/[id]/progress by scoping to the Clerk userId and checking
-- session ownership.
ALTER TABLE public."SessionProgress" ENABLE ROW LEVEL SECURITY;

-- Program breaks: a planned gap in training (injury, holiday, anything else)
-- with a start and end date. See src/lib/programs/schedule.ts
-- (shiftPastBreak) for how creating one pushes the remaining calendar out.
--
-- RLS enabled with zero policies, matching every other table since
-- enable_rls_all_tables.sql — every route goes through the service-role
-- client, which bypasses RLS, so this is "deny all except service role" and
-- not actually a behaviour change for the app. See that migration's comment
-- for the full reasoning; do not add a policy without reading it first.
--
-- Run over the DIRECT Supabase connection (port 5432), not the pooler.

BEGIN;

CREATE TABLE IF NOT EXISTS "ProgramBreak" (
  "id"        TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "programId" TEXT NOT NULL,
  "startDate" DATE NOT NULL,
  "endDate"   DATE NOT NULL,
  "reason"    TEXT,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT "ProgramBreak_programId_fkey"
    FOREIGN KEY ("programId") REFERENCES "Program"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "ProgramBreak_programId_idx" ON "ProgramBreak"("programId");

ALTER TABLE public."ProgramBreak" ENABLE ROW LEVEL SECURITY;

COMMIT;

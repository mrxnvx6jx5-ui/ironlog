-- Typed sections within a session (freestyle + programs).
--   npx prisma db execute --file prisma/migrations/add_workout_sections.sql

CREATE TABLE IF NOT EXISTS public."WorkoutSection" (
  "id"             text PRIMARY KEY,
  "sessionId"      text NOT NULL,
  "name"           text NOT NULL,
  "type"           text NOT NULL,
  "timeCapSeconds" integer,
  "workSeconds"    integer,
  "restSeconds"    integer,
  "rounds"         integer,
  "order"          integer NOT NULL DEFAULT 0,
  "createdAt"      timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "WorkoutSection_sessionId_fkey" FOREIGN KEY ("sessionId")
    REFERENCES public."Session"("id") ON UPDATE CASCADE ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS "WorkoutSection_sessionId_idx" ON public."WorkoutSection" ("sessionId");

ALTER TABLE public."Exercise" ADD COLUMN IF NOT EXISTS "sectionId" text;
DO $$ BEGIN
  ALTER TABLE public."Exercise" ADD CONSTRAINT "Exercise_sectionId_fkey"
    FOREIGN KEY ("sectionId") REFERENCES public."WorkoutSection"("id")
    ON UPDATE CASCADE ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

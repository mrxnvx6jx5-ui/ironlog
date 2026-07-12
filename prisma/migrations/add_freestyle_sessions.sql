-- Freestyle sessions: a Session may be standalone (owned by a user, no program)
-- instead of belonging to a program.
--
--   npx prisma db execute --file prisma/migrations/add_freestyle_sessions.sql

ALTER TABLE public."Session" ALTER COLUMN "programId" DROP NOT NULL;
ALTER TABLE public."Session" ADD COLUMN IF NOT EXISTS "userId" text;
ALTER TABLE public."Session" ADD COLUMN IF NOT EXISTS "isFreestyle" boolean NOT NULL DEFAULT false;

DO $$ BEGIN
  ALTER TABLE public."Session"
    ADD CONSTRAINT "Session_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES public."User"("id")
    ON UPDATE CASCADE ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS "Session_userId_idx" ON public."Session" ("userId");

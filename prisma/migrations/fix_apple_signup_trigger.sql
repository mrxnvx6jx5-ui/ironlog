-- Fix: "Database error saving new user" on Apple sign-in after deleting users.
--
-- Cause: the on_auth_user_created trigger inserts into public."User", but
-- User.email was NOT NULL, and orphan User rows were left behind because
-- WorkoutLog.userId -> User had no ON DELETE CASCADE (so deleting a user with
-- logged workouts failed). Apple also withholds the email on re-authorization,
-- so NEW.email can be null. Any of these makes the AFTER-INSERT trigger raise,
-- which aborts the whole auth sign-up.
--
-- Run in the Supabase SQL editor, or:
--   npx prisma db execute --file prisma/migrations/fix_apple_signup_trigger.sql

-- 1. Make WorkoutLog cascade on user delete (root cause of the orphan rows).
ALTER TABLE public."WorkoutLog" DROP CONSTRAINT IF EXISTS "WorkoutLog_userId_fkey";
ALTER TABLE public."WorkoutLog"
  ADD CONSTRAINT "WorkoutLog_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES public."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- 2. Remove orphan app-side User rows left over from the failed deletes
--    (their WorkoutLogs now cascade away).
DELETE FROM public."User" u
WHERE NOT EXISTS (SELECT 1 FROM auth.users a WHERE a.id::text = u.id);

-- 3. Allow a null email (Apple may not resend it on re-auth).
ALTER TABLE public."User" ALTER COLUMN "email" DROP NOT NULL;

-- 4. Make the signup trigger resilient — never block auth if the app-side row
--    can't be written; /api/onboarding upserts the row anyway.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public."User" ("id", "email")
  VALUES (NEW.id, NEW.email)
  ON CONFLICT ("id") DO NOTHING;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RETURN NEW;
END;
$$;

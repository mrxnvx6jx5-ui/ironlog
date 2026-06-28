-- Run this in the Supabase SQL editor (Dashboard → SQL editor)

-- 1. Training preferences captured by the sign-up wizard (1:1 with User)
CREATE TABLE IF NOT EXISTS "UserPreferences" (
  "id"                    TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "userId"                TEXT NOT NULL UNIQUE,
  -- Goals & experience
  "primaryGoal"           TEXT NOT NULL,
  "experienceLevel"       TEXT NOT NULL,
  -- Schedule & equipment
  "daysPerWeek"           INTEGER NOT NULL,
  "sessionLengthMin"      INTEGER NOT NULL,
  "equipment"             TEXT NOT NULL,
  -- Focus & exercise preferences
  "focusMuscleGroups"     TEXT[] NOT NULL DEFAULT '{}',
  "preferredExercises"    TEXT,
  "avoidedExercises"      TEXT,
  "repRangeStyle"         TEXT,
  -- Constraints & injuries
  "injuries"              TEXT,
  "constraints"           TEXT,
  "ageYears"              INTEGER,
  "bodyweightKg"          DOUBLE PRECISION,
  -- meta
  "onboardingCompletedAt" TIMESTAMPTZ,
  "createdAt"             TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updatedAt"             TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT "UserPreferences_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

-- 2. Ensure every new auth user gets a public."User" row (Apple OR email OTP).
--    Makes the multi-user signup path reliable instead of relying on app code.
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
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 3. Backfill any existing auth users that predate the trigger.
INSERT INTO public."User" ("id", "email")
SELECT id, email FROM auth.users
ON CONFLICT ("id") DO NOTHING;

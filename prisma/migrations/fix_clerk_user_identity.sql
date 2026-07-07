-- Fix: onboarding fails with `UserPreferences_userId_fkey` violation after the
-- Clerk migration.
--
-- Cause: identity is now the Clerk user id (public."User".id, text = "user_..."),
-- but public."User".email still had a UNIQUE constraint. A returning user signs
-- in with the same email under a NEW Clerk id, so onboarding's User insert
-- collides on the email unique index and fails — leaving no User row, which then
-- breaks the UserPreferences foreign key. Apple private-relay emails can repeat
-- for the same reason.
--
-- Run in the Supabase SQL editor, or:
--   npx prisma db execute --file prisma/migrations/fix_clerk_user_identity.sql

-- 1. Email is no longer the identity (Clerk owns that) — drop its uniqueness.
ALTER TABLE public."User" DROP CONSTRAINT IF EXISTS "User_email_key";

-- 2. Remove Supabase-era rows keyed by an auth.users UUID rather than a Clerk id
--    ("user_..."). Their training data cascades away. These are dead accounts;
--    every live user now has a Clerk id.
DELETE FROM public."User" WHERE id NOT LIKE 'user\_%';

-- Enable Row Level Security on every public table.
--
-- Four tables shipped with RLS disabled: UserPreferences, WorkoutSection,
-- ScheduledSession and LibraryExercise. Because the anon key is public by
-- design (it is NEXT_PUBLIC_ and ships in the browser bundle), anyone with the
-- project URL could read, insert, update and delete those tables directly over
-- PostgREST. Confirmed before this migration: an anonymous INSERT into
-- ScheduledSession reached the foreign-key check (23503) rather than being
-- refused, which means only a constraint — not permission — was stopping it.
--
-- NO POLICIES ARE CREATED, deliberately. Every API route goes through the
-- service-role client (src/lib/supabase/admin.ts), and the service_role has
-- BYPASSRLS, so it is unaffected. Nothing in the app reads Supabase with the
-- anon key — src/lib/supabase/{client,server}.ts are imported by no module.
-- RLS enabled with zero policies is therefore "deny all except service role",
-- which is exactly the posture this app wants: authorisation is enforced in the
-- route layer by scoping every query to the Clerk userId.
--
-- Adding a policy later would WIDEN access. Do not add one to "make something
-- work" without first checking whether the caller should be using the route
-- layer instead.
--
-- LibraryExercise is shared, read-only reference data rather than user data,
-- but it is still locked down: it is served through GET /api/library, which
-- requires a signed-in athlete, so there is no reason for it to be world-
-- readable either.
--
-- ENABLE ROW LEVEL SECURITY is idempotent — re-running this is a no-op on
-- tables that already have it, so all twelve are listed to state the intent
-- completely rather than only patching the four that were open.

ALTER TABLE public."User"             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."UserPreferences"  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Program"          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Session"          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."WorkoutSection"   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."ScheduledSession" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."LibraryExercise"  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Exercise"         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."WorkoutLog"       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."SetLog"           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."TrainingFeedback" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."GenerationLog"    ENABLE ROW LEVEL SECURITY;

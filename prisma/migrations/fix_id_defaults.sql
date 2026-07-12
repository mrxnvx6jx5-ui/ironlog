-- WorkoutSection.id and LibraryExercise.id were created without a DB default,
-- so supabase-js inserts (which omit id) hit a NOT NULL violation. Match the
-- other tables (Session etc.) with gen_random_uuid().
--   npx prisma db execute --file prisma/migrations/fix_id_defaults.sql
ALTER TABLE public."WorkoutSection" ALTER COLUMN "id" SET DEFAULT gen_random_uuid();
ALTER TABLE public."LibraryExercise" ALTER COLUMN "id" SET DEFAULT gen_random_uuid();

-- Sex (optional) for energy-expenditure estimates.
--   npx prisma db execute --file prisma/migrations/add_sex.sql
ALTER TABLE public."UserPreferences" ADD COLUMN IF NOT EXISTS "sex" text;

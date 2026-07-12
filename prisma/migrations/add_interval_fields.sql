-- Interval sections: sets per round + rest between rounds.
--   npx prisma db execute --file prisma/migrations/add_interval_fields.sql
ALTER TABLE public."WorkoutSection" ADD COLUMN IF NOT EXISTS "setsPerRound" integer;
ALTER TABLE public."WorkoutSection" ADD COLUMN IF NOT EXISTS "roundRestSeconds" integer;

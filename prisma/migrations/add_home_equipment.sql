-- Multi-select home-gym equipment for the training preferences.
--
--   npx prisma db execute --file prisma/migrations/add_home_equipment.sql

ALTER TABLE public."UserPreferences"
  ADD COLUMN IF NOT EXISTS "homeEquipment" text[] NOT NULL DEFAULT '{}';

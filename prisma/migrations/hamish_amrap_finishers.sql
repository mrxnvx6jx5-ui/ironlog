-- Fix the two AMRAP finishers that violated SKILL.md §12's mandatory rule
-- (more than one exercise, every exercise rep-based) — found by
-- scripts/remediate-timed-exercises.ts, which reports a rule-1 violation
-- rather than guessing a fix, because deciding what belongs in someone's
-- circuit is a programming call, not a mechanical repair. This is that call.
--
-- Lower A "Finisher - Core" held only a Plank: one exercise, and a timed one,
-- so it was never a round of anything. The plank moves to Warm-up, where a
-- short brace before squatting is a normal inclusion, and the AMRAP becomes a
-- genuine two-exercise core circuit — Kneeling Cable Crunch and Reverse
-- Crunch, picked for the same reason recent swaps in this file were: active
-- left elbow tendonitis and right forearm flexor soreness rule out anything
-- grip-loaded (a hanging raise, an ab-wheel rollout), and neither of these
-- asks the forearms for anything.
--
-- Lower B "Finisher - Posterior" held only Glute-Ham Raise, already
-- rep-based — it just needed a partner. Dumbbell Hip Thrust: free weight (the
-- standing brief's preference — no plain two-leg barbell hip thrust is in the
-- library, so dumbbell is the free-weight option), bilateral so it cycles
-- fast in a round, and again nothing for the forearms to grip hard against.
--
-- No loadTarget on any of the three: none has logged history for this
-- athlete, and "no history, no prescribed load" (see
-- hamish_blank_unhistoried_loads.sql) says leave it for him to record.
--
-- Every WHERE below is scoped to this athlete's active program, and the two
-- inserts are guarded by NOT EXISTS so re-running this migration is a no-op.

-- Lower A: relocate Plank out of the AMRAP section into Warm-up.
UPDATE "Exercise" e
   SET "sectionId" = 'd196031d-2f21-4e2a-a88c-68aaf2b6a3c8', -- Warm-up, Lower A
       "order" = 3
  FROM "Session" s, "Program" p
 WHERE s.id = e."sessionId"
   AND p.id = s."programId"
   AND p."userId" = 'user_3Fsy1xUFgohS7iMaCGUxvhZqPL2'
   AND p."isActive" = true
   AND e.id = 'b9a5c170-aae8-4717-af1e-f3a4aaa8fafe'; -- Plank, Lower A

-- Lower A: two rep-based exercises to make "Finisher - Core" a real circuit.
INSERT INTO "Exercise"
  (id, "sessionId", "sectionId", "libraryExerciseId", name, sets, "warmupSets",
   reps, "loadTarget", "restSeconds", role, notes, "order", ephemeral, "perSide", "durationSeconds")
SELECT gen_random_uuid(), 'f5d5c6b7-737b-45bb-91c8-3c88cd0e29b8', '61417805-efb2-4b25-8b83-59a17e2692cb',
       'b05c141c-5ea2-4e76-a2ee-eaafa2072b7b', 'Kneeling Cable Crunch', 1, 0,
       '15', NULL, 30, 'accessory', 'Core circuit — AMRAP quality reps.', 7, false, false, NULL
WHERE EXISTS (SELECT 1 FROM "Program" WHERE id = 'cde106c6-bd7c-4ef6-8b4b-7fe5c93efb62' AND "userId" = 'user_3Fsy1xUFgohS7iMaCGUxvhZqPL2' AND "isActive" = true)
  AND NOT EXISTS (SELECT 1 FROM "Exercise" WHERE "sectionId" = '61417805-efb2-4b25-8b83-59a17e2692cb' AND name = 'Kneeling Cable Crunch');

INSERT INTO "Exercise"
  (id, "sessionId", "sectionId", "libraryExerciseId", name, sets, "warmupSets",
   reps, "loadTarget", "restSeconds", role, notes, "order", ephemeral, "perSide", "durationSeconds")
SELECT gen_random_uuid(), 'f5d5c6b7-737b-45bb-91c8-3c88cd0e29b8', '61417805-efb2-4b25-8b83-59a17e2692cb',
       '9b6822db-818e-4ece-9800-c3051c246887', 'Reverse Crunch', 1, 0,
       '15', NULL, 30, 'accessory', 'Core circuit — AMRAP quality reps.', 8, false, false, NULL
WHERE EXISTS (SELECT 1 FROM "Program" WHERE id = 'cde106c6-bd7c-4ef6-8b4b-7fe5c93efb62' AND "userId" = 'user_3Fsy1xUFgohS7iMaCGUxvhZqPL2' AND "isActive" = true)
  AND NOT EXISTS (SELECT 1 FROM "Exercise" WHERE "sectionId" = '61417805-efb2-4b25-8b83-59a17e2692cb' AND name = 'Reverse Crunch');

-- Lower B: Dumbbell Hip Thrust partners Glute-Ham Raise in "Finisher - Posterior".
INSERT INTO "Exercise"
  (id, "sessionId", "sectionId", "libraryExerciseId", name, sets, "warmupSets",
   reps, "loadTarget", "restSeconds", role, notes, "order", ephemeral, "perSide", "durationSeconds")
SELECT gen_random_uuid(), '148cdfcc-d8b0-4e0c-a7df-1d962dd47e75', '3b442ec9-27bd-4c74-8827-8b006d44b0cc',
       '9bf22e58-bd65-4112-8f9f-5eab51eb891e', 'Dumbbell Hip Thrust', 1, 0,
       '12', NULL, 30, 'accessory', 'Glute finisher — AMRAP quality reps.', 8, false, false, NULL
WHERE EXISTS (SELECT 1 FROM "Program" WHERE id = 'cde106c6-bd7c-4ef6-8b4b-7fe5c93efb62' AND "userId" = 'user_3Fsy1xUFgohS7iMaCGUxvhZqPL2' AND "isActive" = true)
  AND NOT EXISTS (SELECT 1 FROM "Exercise" WHERE "sectionId" = '3b442ec9-27bd-4c74-8827-8b006d44b0cc' AND name = 'Dumbbell Hip Thrust');

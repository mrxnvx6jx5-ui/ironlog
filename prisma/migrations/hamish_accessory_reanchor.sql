-- Re-anchor overshot accessory loads to what was actually lifted, plus one step.
--
-- These four were generated without logged history to anchor to, so the model
-- inferred them from a strong squat and bench and pitched them 1.4-2x above
-- what the athlete has ever done. The six accessories that already match
-- recorded performance (hip thrust, RDL, lateral raise, overhead press, rear
-- delt fly, calf raise) are deliberately untouched.
--
-- Step is the next dumbbell up rather than a percentage: +2kg below 20kg,
-- +2.5kg at 20kg and above, which is how the racks are actually spaced. Halved
-- increments for the 35-49 age band are already reflected in that.
--
-- Main lifts are excluded by warmupSets > 0 — they carry the ramp.
UPDATE "Exercise" e
   SET "loadTarget" = v.new_target
  FROM "Session" s,
       "Program" p,
       (VALUES
         ('Bent-Over Dumbbell Row',         18.0),  -- last 16
         ('Bulgarian Split Dumbbell Lunge',  14.0), -- last 12
         ('Incline Dumbbell Press',          20.0), -- last 18
         ('Single-Arm Dumbbell Row',         22.5)  -- last 20
       ) AS v(name, new_target)
 WHERE s.id = e."sessionId"
   AND p.id = s."programId"
   AND v.name = e.name
   AND p."userId" = 'user_3Fsy1xUFgohS7iMaCGUxvhZqPL2'
   AND p."isArchived" = false
   AND e."warmupSets" = 0;

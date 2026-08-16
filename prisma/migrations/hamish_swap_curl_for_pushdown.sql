-- Seated Dumbbell Curl -> Rope Cable Triceps Pushdown.
--
-- The curl is direct elbow-FLEXOR loading, and the athlete has active left
-- elbow tendonitis plus right forearm flexor soreness, with "hammer curls" in
-- avoidedExercises. §3 says never program into a current injury.
--
-- The replacement was chosen against three constraints at once:
--   * elbow EXTENSION, so it does not load the inflamed flexors;
--   * ROPE, a neutral grip — least grip and pronator demand of the options,
--     which matters with forearm flexor soreness;
--   * PUSHDOWN rather than the overhead extension, keeping the arms at the
--     sides and away from the overhead position his AC joint history argues
--     against.
-- Cable is deliberate and not a breach of his free-weight preference: that
-- preference explicitly carves out movements where the resistance profile is
-- the point, and pushdowns are one.
--
-- It also fills a real gap — the block had no triceps work at all, and triceps
-- are the bench lockout on a bench-focused day.
--
-- loadTarget stays NULL: no logged history for it, so per the "no history, no
-- prescribed load" rule the athlete records what they actually use.
UPDATE "Exercise" e
   SET name = 'Rope Cable Triceps Pushdown',
       "libraryExerciseId" = 'f2c77f96-5579-409f-83fe-70701a98fc32',
       "loadTarget" = NULL
  FROM "Session" s, "Program" p
 WHERE s.id = e."sessionId"
   AND p.id = s."programId"
   AND p."userId" = 'user_3Fsy1xUFgohS7iMaCGUxvhZqPL2'
   AND p."isArchived" = false
   AND e.name = 'Seated Dumbbell Curl';

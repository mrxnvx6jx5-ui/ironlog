-- No history, no prescribed load.
--
-- Seated Dumbbell Curl was programmed at 12kg and has never been logged, so
-- the number was invented. Blanking it lets the athlete record what they
-- actually use, after which the logger pre-fills from that and progression
-- proceeds normally.
--
-- Scoped to exercises with no logged working set anywhere in this athlete's
-- history, so anything he has actually lifted keeps its target.
UPDATE "Exercise" e
   SET "loadTarget" = NULL
  FROM "Session" s, "Program" p
 WHERE s.id = e."sessionId"
   AND p.id = s."programId"
   AND p."userId" = 'user_3Fsy1xUFgohS7iMaCGUxvhZqPL2'
   AND p."isArchived" = false
   AND e."loadTarget" IS NOT NULL
   AND NOT EXISTS (
     SELECT 1 FROM "SetLog" sl
     JOIN "Exercise" e2 ON e2.id = sl."exerciseId"
     JOIN "WorkoutLog" w ON w.id = sl."workoutLogId"
    WHERE e2.name = e.name
      AND w."userId" = 'user_3Fsy1xUFgohS7iMaCGUxvhZqPL2'
      AND sl.warmup = false
      AND sl.load > 0);

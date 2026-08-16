-- Standing brief rules for the primary athlete (SKILL.md §13):
--   * main-lift rest must not exceed 3 minutes
--   * warm-up sets must not outnumber the working sets
--
-- Scoped to exercises carrying ramp-up sets, which by §12 are exactly the main
-- lifts — no accessory in this athlete's live blocks rests beyond 180s, so
-- nothing else needs touching. LEAST() makes this idempotent: rows already
-- inside the caps are unchanged.
UPDATE "Exercise" e
   SET "warmupSets"  = LEAST(e."warmupSets", e.sets),
       "restSeconds" = LEAST(COALESCE(e."restSeconds", 180), 180)
  FROM "Session" s
  JOIN "Program" p ON p.id = s."programId"
 WHERE s.id = e."sessionId"
   AND p."userId" = 'user_3Fsy1xUFgohS7iMaCGUxvhZqPL2'
   AND p."isArchived" = false
   AND e."warmupSets" > 0;

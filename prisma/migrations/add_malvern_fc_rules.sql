-- Append-only versioned config for the Malvern FC generation workflow —
-- equipment, constraints and programming principles the weekly session
-- generator reads. Every save is a NEW row; current rules = highest
-- `version`. Never UPDATE or DELETE a row (see src/lib/malvern-fc-rules.ts).
--   npx prisma db execute --file prisma/migrations/add_malvern_fc_rules.sql
-- (Direct DB connections are unreachable from this dev environment — paste
-- this into the Supabase Dashboard SQL Editor instead, then run
-- `notify pgrst, 'reload schema';` and verify via the REST API.)

CREATE TABLE public."MalvernFcRule" (
  "id"        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "version"   integer NOT NULL,
  "config"    jsonb NOT NULL,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "createdBy" text NOT NULL
);

CREATE UNIQUE INDEX "MalvernFcRule_version_key" ON public."MalvernFcRule" ("version");

ALTER TABLE public."MalvernFcRule" ENABLE ROW LEVEL SECURITY;
-- No policies — only the service-role client (adminRoute / the read-only
-- token route) ever touches this table, same pattern as every other
-- admin-only table in this schema (see enable_rls_all_tables.sql).

-- Seed version 1, transcribed verbatim from the Malvern FC build-plan spec.
-- model corrected from the spec's "claude-opus-5-5" (not a real model id)
-- to "claude-opus-5" — editable on the rules admin page any time regardless.
INSERT INTO public."MalvernFcRule" ("version", "config", "createdBy") VALUES (
  1,
  '{
    "session": { "durationMinMinutes": 40, "durationMaxMinutes": 50, "athletesMin": 2, "athletesMax": 4, "ageRange": "35-50" },
    "equipment": [
      { "id": "rack", "name": "Rogue half rack", "quantity": 1, "singleUser": true, "requiresRack": false, "requires": [], "notes": "Pull-up bar, dip attachment, j-hooks, band attachments" },
      { "id": "barbell", "name": "15 kg barbell + plates to 107.5 kg", "quantity": 1, "singleUser": true, "requiresRack": false, "requires": [], "notes": "Used in rack (j-hooks) or landmine" },
      { "id": "jhooks", "name": "J-hooks (barbell in rack)", "quantity": 1, "singleUser": true, "requiresRack": true, "requires": ["barbell"], "notes": "" },
      { "id": "pullup", "name": "Pull-up bar", "quantity": 1, "singleUser": true, "requiresRack": true, "requires": [], "notes": "" },
      { "id": "dip", "name": "Dip attachment + dip belt", "quantity": 1, "singleUser": true, "requiresRack": true, "requires": [], "notes": "" },
      { "id": "trx", "name": "TRX", "quantity": 1, "singleUser": true, "requiresRack": true, "requires": [], "notes": "" },
      { "id": "cable", "name": "Single pulley, up to 50 kg, handles, lat pulldown and row attachments", "quantity": 1, "singleUser": true, "requiresRack": true, "requires": [], "notes": "" },
      { "id": "bands-anchored", "name": "Resistance bands (rack-anchored)", "quantity": 1, "singleUser": true, "requiresRack": true, "requires": [], "notes": "Hyper Pro is not a band anchor" },
      { "id": "bands-free", "name": "Resistance bands (handheld, no anchor)", "quantity": 4, "singleUser": false, "requiresRack": false, "requires": [], "notes": "" },
      { "id": "landmine", "name": "Landmine (plate-anchored)", "quantity": 1, "singleUser": true, "requiresRack": false, "requires": ["barbell"], "notes": "" },
      { "id": "hyperpro", "name": "Hyper Pro 9-in-1 incl. hamstring curl and leg extension", "quantity": 1, "singleUser": true, "requiresRack": false, "requires": [], "notes": "" },
      { "id": "incline", "name": "Incline bench", "quantity": 1, "singleUser": true, "requiresRack": false, "requires": [], "notes": "" },
      { "id": "rower", "name": "Rower", "quantity": 1, "singleUser": true, "requiresRack": false, "requires": [], "notes": "" },
      { "id": "bike", "name": "Exercise bike", "quantity": 1, "singleUser": true, "requiresRack": false, "requires": [], "notes": "" },
      { "id": "dumbbells", "name": "Dumbbell pairs 5 to 25 kg", "quantity": 4, "singleUser": false, "requiresRack": false, "requires": [], "notes": "Assumed enough pairs for 4 athletes; edit if not" },
      { "id": "rope", "name": "Skipping rope", "quantity": 1, "singleUser": true, "requiresRack": false, "requires": [], "notes": "Assumed 1; edit if more" },
      { "id": "box", "name": "Step-up box", "quantity": 1, "singleUser": true, "requiresRack": false, "requires": [], "notes": "" },
      { "id": "slant", "name": "Slant board", "quantity": 1, "singleUser": true, "requiresRack": false, "requires": [], "notes": "" }
    ],
    "athleteContext": "Group of friends aged 35-50, experienced in field hockey and running training. No one plays field hockey any more. Sessions are cross-training.",
    "programmingPrinciples": "- Concurrent rotating circuits: each athlete owns a station in a block and rotates. No queuing, no idle time.\n- Equipment conflicts are a hard constraint. Single-user items and anything rack-dependent cannot be used by two athletes in the same slot.\n- Fit within the session duration. Rest times (set rest vs round rest) are the main lever. Four blocks at three rounds usually runs too long.\n- Balance movement patterns (hinge, squat, push, pull, conditioning, core). Flag pull-heavy vs press-heavy imbalance in the notes.\n- Do not repeat exercises from the repeat window.\n- Rower and bike calories are not comparable. Target effort against the athlete''s own previous effort.\n- If athlete count changes mid-session, write explicit notes for excluded athletes.\n- Plain language, Australian English, no hype.",
    "repeatWindowWeeks": 4,
    "model": "claude-opus-5",
    "maxTurns": 30
  }'::jsonb,
  'seed'
);

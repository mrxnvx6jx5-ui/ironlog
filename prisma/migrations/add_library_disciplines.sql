-- docs/program-creation.md Step 1 — Yoga and Pilates as exercise types.
--
-- 1. "disciplines" tags yoga/Pilates exercises — the only two training
--    types not derived from "category" (see src/lib/programs/
--    training-types.ts).
-- 2. Four existing active exercises are tagged rather than duplicated —
--    found by checking the full library (active, inactive and archived)
--    first, per the doc's own rule, including an exact-name pass over
--    every proposed exercise before writing this file.
-- 3. 46 new custom exercises (22 yoga, 24 Pilates), all bodyweight, no
--    equipment, source = 'custom' — a deliberate, recorded exception to
--    "GitHub is the only source of library exercises" (see
--    docs/exercise-overhaul.md). Several obvious names (Cat-Cow, Downward
--    Dog, Pigeon Pose, Upward Dog, Bird Dog) are already taken by ARCHIVED
--    rows of the same name (LibraryExercise.name is unique regardless of
--    archived status), so those use a clearly distinct name instead of
--    colliding.
--
-- Apply by hand in the Supabase SQL editor — do not run `prisma migrate` or
-- `prisma db execute`. Rollback: add_library_disciplines_rollback.sql
-- (archives the new rows rather than deleting them, and un-tags the four
-- existing rows — see that file's own note on why it never drops the column).

BEGIN;

ALTER TABLE public."LibraryExercise"
  ADD COLUMN IF NOT EXISTS "disciplines" text[] NOT NULL DEFAULT '{}';

-- Tag existing active exercises instead of duplicating them.
UPDATE public."LibraryExercise" SET "disciplines" = array_append("disciplines", 'yoga')
  WHERE name = 'Child''s Pose' AND "isActive" = true AND "isArchived" = false
    AND NOT ('yoga' = ANY("disciplines"));
UPDATE public."LibraryExercise" SET "disciplines" = array_append("disciplines", 'yoga')
  WHERE name = 'Cat Stretch' AND "isActive" = true AND "isArchived" = false
    AND NOT ('yoga' = ANY("disciplines"));
UPDATE public."LibraryExercise" SET "disciplines" = array_append("disciplines", 'yoga')
  WHERE name = 'Seated Spinal Twist' AND "isActive" = true AND "isArchived" = false
    AND NOT ('yoga' = ANY("disciplines"));
UPDATE public."LibraryExercise" SET "disciplines" = array_cat("disciplines", ARRAY['yoga', 'pilates'])
  WHERE name = 'Plank' AND "isActive" = true AND "isArchived" = false
    AND NOT ('yoga' = ANY("disciplines")) AND NOT ('pilates' = ANY("disciplines"));

-- 22 new yoga exercises.
INSERT INTO public."LibraryExercise" (name, category, "muscleGroup", equipment, instructions, "isActive", source, disciplines)
VALUES
  ('Mountain Pose', 'mobility', 'full_body', 'bodyweight', 'Stand tall, feet together, weight even, crown lifting, shoulders down. Hold 5-8 breaths.', true, 'custom', ARRAY['yoga']),
  ('Downward-Facing Dog', 'mobility', 'shoulders', 'bodyweight', 'From hands and knees, tuck toes and lift hips into an inverted V, heels reaching toward the floor. Hold 5-8 breaths. Avoid if: wrist pain, uncontrolled high blood pressure, late pregnancy.', true, 'custom', ARRAY['yoga']),
  ('Standing Forward Fold', 'mobility', 'hamstrings', 'bodyweight', 'Hinge at the hips and fold forward, knees soft, head hanging. Hold 5-8 breaths. Avoid if: acute low back pain, sciatica flare-up.', true, 'custom', ARRAY['yoga']),
  ('Low Lunge', 'mobility', 'quads', 'bodyweight', 'Step one foot forward into a kneeling lunge, back knee down, hips sinking forward. Hold, then switch sides. Avoid if: knee pain in the back knee.', true, 'custom', ARRAY['yoga']),
  ('High Lunge (Crescent Lunge)', 'mobility', 'quads', 'bodyweight', 'Step one foot forward into a standing lunge, back heel lifted, arms overhead. Hold, then switch sides. Avoid if: balance impairment, knee pain.', true, 'custom', ARRAY['yoga']),
  ('Warrior I', 'mobility', 'quads', 'bodyweight', 'Back heel down at an angle, front knee bent, arms overhead, hips facing forward. Hold, then switch sides. Avoid if: knee or hip pain on the front leg.', true, 'custom', ARRAY['yoga']),
  ('Warrior II', 'mobility', 'quads', 'bodyweight', 'From a wide stance, front knee bent, arms reaching out to the sides, gaze over the front hand. Hold, then switch sides. Avoid if: knee pain on the front leg.', true, 'custom', ARRAY['yoga']),
  ('Warrior III', 'mobility', 'hamstrings', 'bodyweight', 'Hinge forward onto one leg, lifting the other leg straight behind, arms forward, body in one line. Hold, then switch sides. Avoid if: balance impairment, uncontrolled blood pressure.', true, 'custom', ARRAY['yoga']),
  ('Triangle Pose', 'mobility', 'hamstrings', 'bodyweight', 'From a wide stance, reach the front hand down to the shin or floor, back hand reaching up. Hold, then switch sides. Avoid if: neck issues, low blood pressure.', true, 'custom', ARRAY['yoga']),
  ('Tree Pose', 'mobility', 'glutes', 'bodyweight', 'Stand on one leg, other foot placed on the inner calf or thigh (not the knee), hands at heart or overhead. Hold, then switch sides. Avoid if: balance impairment.', true, 'custom', ARRAY['yoga']),
  ('Chair Pose', 'mobility', 'quads', 'bodyweight', 'Bend the knees and sit the hips back as if into a chair, arms forward or overhead. Hold 5-8 breaths. Avoid if: knee pain, low blood pressure.', true, 'custom', ARRAY['yoga']),
  ('Bridge Pose', 'mobility', 'glutes', 'bodyweight', 'Lie on the back, knees bent, feet flat, lift the hips, press through the feet. Hold or pulse gently. Avoid if: neck pain, recent back injury.', true, 'custom', ARRAY['yoga']),
  ('Cobra Pose', 'mobility', 'back', 'bodyweight', 'Lie face down, hands under shoulders, press the chest up gently, elbows slightly bent. Hold 3-5 breaths. Avoid if: acute low back pain, pregnancy.', true, 'custom', ARRAY['yoga']),
  ('Upward-Facing Dog', 'mobility', 'back', 'bodyweight', 'From prone, press through the hands to lift the chest and thighs, shoulders stacked over wrists. Hold 3-5 breaths. Avoid if: low back pain, wrist pain, pregnancy.', true, 'custom', ARRAY['yoga']),
  ('Seated Forward Fold', 'mobility', 'hamstrings', 'bodyweight', 'Sit with legs extended, hinge forward from the hips toward the feet. Hold 5-8 breaths. Avoid if: acute low back pain, sciatica.', true, 'custom', ARRAY['yoga']),
  ('Pigeon Pose (Yoga)', 'mobility', 'glutes', 'bodyweight', 'From hands and knees, bring one knee forward and out, extend the other leg back, fold forward over the front leg. Hold, then switch sides. Avoid if: knee injuries, hip replacement.', true, 'custom', ARRAY['yoga']),
  ('Happy Baby Pose', 'mobility', 'glutes', 'bodyweight', 'Lie on the back, knees to chest, hold the outer feet, rock gently side to side. Hold 5-8 breaths. Avoid if: knee pain, late pregnancy.', true, 'custom', ARRAY['yoga']),
  ('Reclined Bound Angle Pose', 'mobility', 'adductors', 'bodyweight', 'Lie on the back, soles of the feet together, knees falling open. Support with cushions if tight. Hold 1-2 minutes. Avoid if: groin or hip injury.', true, 'custom', ARRAY['yoga']),
  ('Legs-Up-The-Wall Pose', 'mobility', 'full_body', 'bodyweight', 'Lie on the back with legs resting up a wall, arms relaxed. Hold 2-5 minutes. Avoid if: glaucoma, uncontrolled blood pressure, late pregnancy.', true, 'custom', ARRAY['yoga']),
  ('Corpse Pose (Savasana)', 'mobility', 'full_body', 'bodyweight', 'Lie flat on the back, arms and legs relaxed, eyes closed. Hold 3-5 minutes. Suitable for everyone as a finishing pose.', true, 'custom', ARRAY['yoga']),
  ('Boat Pose', 'mobility', 'core', 'bodyweight', 'Balance on the sit bones, feet off the floor, shins parallel or legs extended, arms forward. Hold 20-30 seconds. Avoid if: low back pain, pregnancy.', true, 'custom', ARRAY['yoga']),
  ('Eagle Pose', 'mobility', 'shoulders', 'bodyweight', 'Stand on one leg, wrap the other leg around it, wrap the arms around each other at the elbows. Hold, then switch sides. Avoid if: knee injury, shoulder injury, balance impairment.', true, 'custom', ARRAY['yoga'])
;

-- 24 new Pilates exercises.
INSERT INTO public."LibraryExercise" (name, category, "muscleGroup", equipment, instructions, "isActive", source, disciplines)
VALUES
  ('Pelvic Curl', 'mobility', 'glutes', 'bodyweight', 'Lie on the back, knees bent, feet flat. Curl the pelvis and lift the spine off the floor one vertebra at a time, then lower the same way. Repeat 8-10 times. Avoid if: acute low back pain.', true, 'custom', ARRAY['pilates']),
  ('Pelvic Tilt (Imprint/Neutral)', 'mobility', 'core', 'bodyweight', 'Lie on the back, knees bent. Flatten the low back into the floor, then release to neutral. Repeat 8-10 times.', true, 'custom', ARRAY['pilates']),
  ('Chest Lift (Curl-Up)', 'mobility', 'core', 'bodyweight', 'Lie on the back, knees bent, hands behind the head. Curl the head and shoulders off the floor, then lower. Repeat 8-10 times. Avoid if: neck pain, acute low back pain.', true, 'custom', ARRAY['pilates']),
  ('The Hundred', 'mobility', 'core', 'bodyweight', 'Lie on the back, legs tabletop or extended, head and shoulders lifted, arms pumping by the hips. Pump for 100 counts in rhythm with the breath. Avoid if: neck pain, acute low back pain, pregnancy.', true, 'custom', ARRAY['pilates']),
  ('Single Leg Circle', 'mobility', 'core', 'bodyweight', 'Lie on the back, one leg extended to the ceiling, circle it across the body and around. Repeat, then switch sides. Avoid if: hip impingement, acute low back pain.', true, 'custom', ARRAY['pilates']),
  ('Rolling Like a Ball', 'mobility', 'core', 'bodyweight', 'Sit balanced, knees drawn in, hands on shins. Roll back onto the shoulders and back up to balance, using core control. Repeat 6-8 times. Avoid if: neck issues, osteoporosis, recent spinal surgery.', true, 'custom', ARRAY['pilates']),
  ('Single Leg Stretch', 'mobility', 'core', 'bodyweight', 'Lie on the back, head and shoulders lifted, one knee to chest, other leg extended. Switch legs in a steady rhythm. Avoid if: neck pain, acute low back pain.', true, 'custom', ARRAY['pilates']),
  ('Double Leg Stretch', 'mobility', 'core', 'bodyweight', 'Lie on the back, head and shoulders lifted, knees to chest, then extend arms and legs out and circle back. Repeat 6-8 times. Avoid if: neck pain, acute low back pain.', true, 'custom', ARRAY['pilates']),
  ('Spine Stretch Forward', 'mobility', 'hamstrings', 'bodyweight', 'Sit tall, legs extended wider than hips, arms forward. Round forward reaching past the feet, then stack back up. Repeat 5-6 times. Avoid if: acute low back pain.', true, 'custom', ARRAY['pilates']),
  ('Saw', 'mobility', 'back', 'bodyweight', 'Sit tall, legs wide, arms out to the sides. Twist and reach one hand past the opposite foot, then return, alternating sides. Avoid if: recent spinal surgery.', true, 'custom', ARRAY['pilates']),
  ('Swan Prep', 'mobility', 'back', 'bodyweight', 'Lie face down, hands under shoulders. Press up gently to lift the chest, keeping the lower ribs down. Repeat 6-8 times. Avoid if: acute low back pain, pregnancy.', true, 'custom', ARRAY['pilates']),
  ('Single Leg Kick', 'mobility', 'back', 'bodyweight', 'Lie face down propped on the forearms. Kick one heel toward the glute twice, then switch legs. Avoid if: knee pain, low back pain.', true, 'custom', ARRAY['pilates']),
  ('Shoulder Bridge', 'mobility', 'glutes', 'bodyweight', 'Lie on the back, knees bent, feet flat. Lift the hips to a straight line from knees to shoulders, hold, then lower with control. Avoid if: neck pain, recent back injury.', true, 'custom', ARRAY['pilates']),
  ('Side-Lying Leg Lift', 'mobility', 'glutes', 'bodyweight', 'Lie on one side, body in a long line. Lift the top leg a small height and lower with control. Repeat, then switch sides. Avoid if: hip impingement.', true, 'custom', ARRAY['pilates']),
  ('Side-Lying Leg Circles', 'mobility', 'glutes', 'bodyweight', 'Lie on one side, top leg lifted slightly, draw small circles with the foot. Repeat, then switch sides and direction. Avoid if: hip impingement.', true, 'custom', ARRAY['pilates']),
  ('Criss-Cross', 'mobility', 'core', 'bodyweight', 'Lie on the back, head and shoulders lifted, hands behind the head. Rotate bringing one elbow toward the opposite knee, alternating sides. Avoid if: neck pain, acute low back pain.', true, 'custom', ARRAY['pilates']),
  ('Spine Twist (Seated)', 'mobility', 'core', 'bodyweight', 'Sit tall, legs extended, arms out to the sides. Rotate the torso side to side in small, controlled pulses. Avoid if: recent spinal surgery.', true, 'custom', ARRAY['pilates']),
  ('Roll-Up', 'mobility', 'core', 'bodyweight', 'Lie on the back, legs extended, arms overhead. Roll up slowly to sitting and reach forward, then roll back down one vertebra at a time. Repeat 4-6 times. Avoid if: acute low back pain, osteoporosis.', true, 'custom', ARRAY['pilates']),
  ('Roll-Down', 'mobility', 'core', 'bodyweight', 'Sit or stand tall, slowly round the spine down toward the thighs or floor, then stack back up. A gentler alternative to the Roll-Up. Avoid if: acute low back pain.', true, 'custom', ARRAY['pilates']),
  ('Side Plank', 'mobility', 'shoulders', 'bodyweight', 'Lie on one side, prop up on the forearm or hand, lift the hips so the body is in a straight line. Hold, then switch sides. Avoid if: shoulder or wrist pain.', true, 'custom', ARRAY['pilates']),
  ('Swimming (Pilates)', 'mobility', 'back', 'bodyweight', 'Lie face down, arms and legs extended. Lift and alternate opposite arm and leg in a steady, swimming-like rhythm. Avoid if: acute low back pain.', true, 'custom', ARRAY['pilates']),
  ('Bird Dog (Quadruped)', 'mobility', 'core', 'bodyweight', 'From hands and knees, extend one arm and the opposite leg until level with the body, keeping the hips square. Hold, then switch sides. Avoid if: wrist pain, balance impairment.', true, 'custom', ARRAY['pilates']),
  ('Mermaid Stretch', 'mobility', 'back', 'bodyweight', 'Sit with legs folded to one side, reach the top arm overhead and lean away. Hold, then switch sides. Avoid if: shoulder impingement on the reaching arm.', true, 'custom', ARRAY['pilates']),
  ('Teaser Prep', 'mobility', 'core', 'bodyweight', 'Lie on the back, knees bent, arms reaching forward. Curl up to balance on the sit bones in a V-shape, then lower with control. Repeat 4-6 times. Avoid if: acute low back pain, neck pain.', true, 'custom', ARRAY['pilates'])
;

COMMIT;

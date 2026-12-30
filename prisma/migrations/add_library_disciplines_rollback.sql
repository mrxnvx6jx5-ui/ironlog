-- Rollback for add_library_disciplines.sql.
--
-- Archives the 46 new custom exercises rather than deleting them — by the
-- time a rollback runs, an athlete's program or logged history may already
-- reference one (ground rule 3, docs/exercise-overhaul.md: hidden from the
-- library, never a deletion). Un-tags the four existing exercises that were
-- tagged instead of duplicated, back to how they were before.
--
-- Does NOT drop the "disciplines" column. By the time anyone considers this
-- rollback, an athlete may have logged history against one of these rows,
-- or the app may have written other tags to this column — dropping it would
-- discard that, not just this migration's own changes.
--
-- Apply by hand in the Supabase SQL editor — do not run `prisma migrate` or
-- `prisma db execute`.

BEGIN;

UPDATE public."LibraryExercise" SET "isArchived" = true
  WHERE source = 'custom' AND name IN (
    'Mountain Pose', 'Downward-Facing Dog', 'Standing Forward Fold', 'Low Lunge',
    'High Lunge (Crescent Lunge)', 'Warrior I', 'Warrior II', 'Warrior III',
    'Triangle Pose', 'Tree Pose', 'Chair Pose', 'Bridge Pose', 'Cobra Pose',
    'Upward-Facing Dog', 'Seated Forward Fold', 'Pigeon Pose (Yoga)',
    'Happy Baby Pose', 'Reclined Bound Angle Pose', 'Legs-Up-The-Wall Pose',
    'Corpse Pose (Savasana)', 'Boat Pose', 'Eagle Pose',
    'Pelvic Curl', 'Pelvic Tilt (Imprint/Neutral)', 'Chest Lift (Curl-Up)',
    'The Hundred', 'Single Leg Circle', 'Rolling Like a Ball', 'Single Leg Stretch',
    'Double Leg Stretch', 'Spine Stretch Forward', 'Saw', 'Swan Prep',
    'Single Leg Kick', 'Shoulder Bridge', 'Side-Lying Leg Lift',
    'Side-Lying Leg Circles', 'Criss-Cross', 'Spine Twist (Seated)', 'Roll-Up',
    'Roll-Down', 'Side Plank', 'Swimming (Pilates)', 'Bird Dog (Quadruped)',
    'Mermaid Stretch', 'Teaser Prep'
  );

UPDATE public."LibraryExercise" SET "disciplines" = array_remove("disciplines", 'yoga')
  WHERE name IN ('Child''s Pose', 'Cat Stretch', 'Seated Spinal Twist', 'Plank');
UPDATE public."LibraryExercise" SET "disciplines" = array_remove("disciplines", 'pilates')
  WHERE name = 'Plank';

COMMIT;

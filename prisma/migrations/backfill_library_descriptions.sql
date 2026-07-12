-- Backfill: the 48 legacy library exercises left with a placeholder instruction
-- and no video. Give each a real key-point description and a YouTube
-- "proper form" video link.
--
--   npx prisma db execute --file prisma/migrations/backfill_library_descriptions.sql

UPDATE public."LibraryExercise" le
SET instructions = v.instr
FROM (VALUES
  ('Turkish Get-up', 'Lie on your back holding a weight straight up in one hand. Stand up in stages — roll to the elbow, to the hand, bridge the hips, sweep the leg to a lunge, then stand — keeping the weight locked overhead throughout. Reverse the steps to return.'),
  ('Band Pull-apart', 'Hold a resistance band at shoulder height with straight arms. Pull the band apart by squeezing the shoulder blades together, keep the arms straight, then return under control.'),
  ('Banded Good Morning', 'Loop a band under your feet and over the back of the shoulders. Hinge at the hips with a flat back until you feel a hamstring stretch, then drive the hips forward to stand tall.'),
  ('Rowing Machine', 'Drive with the legs first, then lean back slightly and pull the handle to the lower ribs. Return in reverse — arms, hips, then knees. Keep a strong flat back and a steady rhythm.'),
  ('Assault Bike', 'Drive with both arms and legs together at a consistent cadence. Keep an upright posture and raise effort by pushing and pulling harder rather than bouncing in the seat.'),
  ('90/90 Hip Rotation', 'Sit with both knees bent at 90° — one leg in front, one to the side. Rotate both knees to the opposite side keeping the chest tall, then rotate back. Move slowly through a comfortable range.'),
  ('Thoracic Rotation', 'On all fours or side-lying, place one hand behind the head. Rotate the elbow up and open through the upper back, following it with your eyes, then return. Keep the lower back still.'),
  ('Back Squat', 'With the bar on your upper back, brace and set your stance. Sit down and back to at least parallel with knees tracking over the toes, then drive up through mid-foot to stand tall.'),
  ('Front Squat', 'Rack the bar across the front delts with high elbows. Brace, sit straight down keeping the torso upright and elbows up, then drive out of the bottom.'),
  ('Barbell Bench Press', 'Set the shoulder blades back and down. Lower the bar to the mid-chest with elbows about 45°, then press up and slightly back to lockout.'),
  ('Close-Grip Bench Press', 'Grip just inside shoulder width. Lower the bar to the lower chest keeping the elbows tucked, then press to lockout — emphasises the triceps.'),
  ('Conventional Deadlift', 'Bar over mid-foot, hinge to grip just outside the knees. Brace, take the slack out, and drive the floor away keeping the bar close, locking out with the hips.'),
  ('Romanian Deadlift', 'From standing, push the hips back with a soft knee bend, lowering the bar down the thighs until you feel a hamstring stretch, then drive the hips forward to stand.'),
  ('Sumo Deadlift', 'Take a wide stance with toes out and grip inside the knees. Brace, open the knees, and drive through the floor keeping the bar close and chest up.'),
  ('Overhead Press', 'From the racked position at the shoulders, brace the glutes and core and press the bar overhead to lockout, moving the head back then through as the bar passes.'),
  ('Push Press', 'Dip at the knees, then explosively drive the bar overhead using the legs, finishing with a hard press to lockout.'),
  ('Pendlay Row', 'From a flat-back hinge, pull the bar from the floor explosively to the lower chest, then return it to the floor and reset each rep.'),
  ('Barbell Lunge', 'With the bar on your back, step into a stable stance and lower the back knee toward the floor keeping the front shin near vertical, then drive through the front heel.'),
  ('Dumbbell Bench Press', 'Lie back with a dumbbell in each hand at chest level. Press up until the arms are extended, then lower under control to a deep stretch.'),
  ('Incline Dumbbell Press', 'Set the bench to ~30°. Press the dumbbells up and slightly together, then lower under control to the upper chest.'),
  ('Dumbbell Shoulder Press', 'Seated or standing, press the dumbbells from shoulder height to overhead, then lower under control.'),
  ('Arnold Press', 'Start with palms facing you at shoulder height. Rotate the palms outward as you press overhead, then reverse the rotation on the way down.'),
  ('Dumbbell Romanian Deadlift', 'Holding dumbbells, push the hips back with soft knees, lowering the weights down the legs until a hamstring stretch, then drive the hips forward to stand tall.'),
  ('Bulgarian Split Squat', 'Rear foot elevated on a bench, lower straight down over the front leg until the back knee nears the floor, then drive up through the front heel.'),
  ('Dumbbell Lunge', 'Holding dumbbells, step into a lunge and lower the back knee toward the floor, then drive through the front heel to return.'),
  ('Goblet Squat', 'Hold a dumbbell at your chest. Sit straight down between the hips keeping the chest tall, then drive up.'),
  ('Dumbbell Fly', 'Lie back with a soft elbow bend. Open the arms in a wide arc until you feel a chest stretch, then squeeze the chest to bring them together.'),
  ('Dumbbell Curl', 'Elbows pinned to the sides, curl the dumbbells up with a controlled squeeze, then lower to full extension.'),
  ('Hammer Curl', 'With a neutral (palms-in) grip, curl the dumbbells keeping the elbows fixed, then lower under control.'),
  ('Dumbbell Pullover', 'Hold one dumbbell over the chest with a slight elbow bend. Lower it behind the head for a stretch, then pull back over the chest keeping the ribs down.'),
  ('Leg Press', 'Feet shoulder-width on the platform. Lower until the knees reach ~90° keeping the lower back down, then press through the whole foot without locking hard.'),
  ('Hack Squat', 'Shoulders under the pads, feet mid-platform. Lower under control to depth, then drive up through the whole foot.'),
  ('Leg Extension', 'Align the knee with the pivot. Extend to straight legs, squeeze the quads, then lower under control.'),
  ('Lying Leg Curl', 'Face down with ankles on the pad. Curl the pad toward the glutes, squeeze the hamstrings, then lower slowly.'),
  ('Seated Leg Curl', 'Seated with the pad on the lower legs, curl down flexing the hamstrings, then return under control.'),
  ('Standing Calf Raise', 'Balls of the feet on the platform. Rise onto the toes as high as possible, pause, then lower into a full stretch.'),
  ('Seated Calf Raise', 'Pad on the knees, balls of the feet on the platform. Press up onto the toes, pause, then lower into a stretch — targets the soleus.'),
  ('Lat Pulldown', 'Set the thigh pad and grip the bar. Pull it to the upper chest driving the elbows down and back, then control it back to a full stretch.'),
  ('Cable Fly', 'Set the pulleys and take a staggered stance. Bring the handles together in a wide arc with a slight elbow bend, then control the return.'),
  ('Triceps Pushdown', 'Elbows pinned at the sides, push the bar or rope down to full extension, squeeze the triceps, then control the return to ~90°.'),
  ('Cable Curl', 'Elbows fixed at the sides, curl the bar or handle up with a strong squeeze, then lower under control.'),
  ('Face Pull', 'Set the rope at face height. Pull toward the forehead flaring the elbows high and externally rotating, then control the return.'),
  ('Chin-up', 'Hang from a bar with an underhand, shoulder-width grip. Pull the chest toward the bar, then lower to a full hang.'),
  ('Dip', 'Support yourself on parallel bars leaning slightly forward. Lower until the elbows reach ~90°, then press back to lockout.'),
  ('Bodyweight Squat', 'Feet shoulder-width, sit down and back to at least parallel keeping the chest tall and knees tracking the toes, then stand.'),
  ('EZ-Bar Curl', 'Grip the angled bar with elbows pinned. Curl up with a controlled squeeze, then lower to full extension.'),
  ('Skullcrusher', 'Lie back with the arms vertical. Bend at the elbows to lower the bar toward the forehead, then extend back to lockout keeping the elbows still.'),
  ('Kettlebell Swing', 'Hinge at the hips to hike the kettlebell back, then snap the hips forward to swing it to chest height. Let it float, then absorb it back into the next hinge.')
) AS v(name, instr)
WHERE le.name = v.name;

-- Any remaining placeholder gets a sensible generic description.
UPDATE public."LibraryExercise"
SET instructions = 'Set up in a strong, stable position for the ' || name || '. Move through a full range of motion under control, keep tension on the target muscles, and maintain good technique on every rep.'
WHERE instructions = 'Perform with controlled, full-range form.';

-- Fill any missing video with a YouTube "proper form" search link.
UPDATE public."LibraryExercise"
SET "videoUrl" = 'https://www.youtube.com/results?search_query=' || replace(name, ' ', '+') || '+proper+form'
WHERE "videoUrl" IS NULL OR "videoUrl" = '';

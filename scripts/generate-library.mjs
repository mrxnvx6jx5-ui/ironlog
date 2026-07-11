// Generates ~800 library exercises with mandatory instructions and a YouTube
// "proper form" search link as the (optional) video, then writes a SQL seed to
// prisma/migrations/expand_library_800.sql.
//
//   node scripts/generate-library.mjs
//
// Deterministic: same input → same output (no randomness).

import { writeFileSync } from "node:fs";

const rows = [];
const seen = new Set();

function add(name, category, muscleGroup, equipment, keys) {
  const n = name.replace(/\s+/g, " ").trim();
  if (seen.has(n)) return;
  seen.add(n);
  const instructions = `Set up safely and brace your core. Key points: ${keys.join("; ")}. Move under control and breathe.`;
  rows.push({ name: n, category, muscleGroup, equipment, instructions });
}

// ---- Resistance families -----------------------------------------------------
// Each family expands over equipment / angle / grip / unilateral / band.
const EQUIP_LABEL = {
  barbell: "Barbell", dumbbell: "Dumbbell", machine: "Machine", cable: "Cable",
  smith: "Smith Machine", kettlebell: "Kettlebell", bands: "Resistance Band",
  bodyweight: "", ezbar: "EZ-Bar", trapbar: "Trap-Bar", plate: "Plate",
};

const families = [
  { base: "Bench Press", muscle: "chest", equip: ["barbell","dumbbell","smith","machine"], angles: ["Flat","Incline","Decline"],
    keys: ["retract the shoulder blades and keep them pinned","lower the load to the mid-chest with elbows ~45°","press up and slightly back to lockout","keep wrists stacked over elbows"] },
  { base: "Chest Fly", muscle: "chest", equip: ["dumbbell","cable","machine"], angles: ["Flat","Incline"],
    keys: ["keep a soft bend in the elbows throughout","open the arms in a wide arc until you feel a chest stretch","squeeze the chest to bring the hands together","avoid pressing — lead with the elbows"] },
  { base: "Push-up", muscle: "chest", equip: ["bodyweight"], variants: ["","Incline","Decline","Diamond","Wide-Grip","Archer","Pike","Deficit","Tempo"],
    keys: ["keep a straight line from head to heels","lower until the chest is just off the floor","tuck the elbows to ~45°","push the floor away and brace the core"] },
  { base: "Cable Crossover", muscle: "chest", equip: ["cable"], variants: ["High","Mid","Low"],
    keys: ["stagger the stance for balance","drive the handles together in an arc","keep a slight elbow bend","control the return until you feel a stretch"] },
  { base: "Row", muscle: "back", equip: ["barbell","dumbbell","cable","machine","smith"], variants: ["","Bent-Over","Chest-Supported","Pendlay","T-Bar","Seated"],
    keys: ["hinge at the hips with a flat back","pull the load to the lower ribs","drive the elbows back and squeeze the shoulder blades","control the eccentric — don't heave"] },
  { base: "Lat Pulldown", muscle: "back", equip: ["cable","machine"], variants: ["Wide-Grip","Close-Grip","Neutral-Grip","Underhand"],
    keys: ["set the thigh pad and grip the bar","pull the bar to the upper chest","drive the elbows down and back","control the bar back to full stretch"] },
  { base: "Pull-up", muscle: "back", equip: ["bodyweight"], variants: ["","Chin-up","Neutral-Grip","Wide-Grip","Weighted","Assisted","Commando"],
    keys: ["start from a dead hang with shoulders engaged","pull the chest toward the bar","drive the elbows down and back","lower under control to a full hang"] },
  { base: "Deadlift", muscle: "hamstrings", equip: ["barbell","trapbar","dumbbell"], variants: ["Conventional","Sumo","Romanian","Stiff-Leg","Deficit","Rack Pull","Snatch-Grip","Single-Leg"],
    keys: ["set the bar over mid-foot and hinge to grip","brace hard and take the slack out of the bar","drive the floor away keeping the bar close","lock out with the hips, don't hyperextend"] },
  { base: "Shrug", muscle: "back", equip: ["barbell","dumbbell","cable","machine","smith"], variants: [],
    keys: ["stand tall holding the load at arm's length","elevate the shoulders straight up","pause at the top","lower under control — no rolling"] },
  { base: "Face Pull", muscle: "shoulders", equip: ["cable","bands"], variants: [],
    keys: ["set the rope at face height","pull toward the forehead flaring the elbows high","externally rotate at the end range","control the return"] },
  { base: "Squat", muscle: "quads", equip: ["barbell","dumbbell","smith","machine"], variants: ["Back","Front","High-Bar","Low-Bar","Box","Pause","Goblet","Zercher","Hack","Overhead","Split"],
    keys: ["brace the core and set the feet shoulder-width","break at the hips and knees together","descend to at least parallel with knees tracking toes","drive up through mid-foot to stand tall"] },
  { base: "Lunge", muscle: "quads", equip: ["barbell","dumbbell","bodyweight","smith"], variants: ["Walking","Reverse","Forward","Lateral","Curtsy","Deficit","Bulgarian Split","Split"],
    keys: ["step into a stable stance","lower the back knee toward the floor","keep the front shin near vertical","drive through the front heel to return"] },
  { base: "Leg Press", muscle: "quads", equip: ["machine"], variants: ["","Single-Leg","Narrow-Stance","Wide-Stance","High-Foot","Low-Foot"],
    keys: ["set the feet on the platform and release the safeties","lower until the knees reach ~90°","keep the lower back on the pad","press through the whole foot without locking hard"] },
  { base: "Leg Extension", muscle: "quads", equip: ["machine"], variants: ["","Single-Leg"],
    keys: ["align the knee with the machine pivot","extend to straight legs","squeeze the quads at the top","lower under control"] },
  { base: "Leg Curl", muscle: "hamstrings", equip: ["machine"], variants: ["Lying","Seated","Standing"],
    keys: ["align the knee with the pivot","curl the pad toward the glutes","squeeze the hamstrings","control the return"] },
  { base: "Hip Thrust", muscle: "glutes", equip: ["barbell","dumbbell","machine","bands"], variants: ["","Single-Leg"],
    keys: ["set the upper back on a bench","drive through the heels to full hip extension","squeeze the glutes and keep ribs down","lower under control"] },
  { base: "Glute Bridge", muscle: "glutes", equip: ["bodyweight","barbell","bands"], variants: ["","Single-Leg","Frog"],
    keys: ["lie down with feet flat","drive the hips up squeezing the glutes","keep the core braced","lower without touching down fully"] },
  { base: "Calf Raise", muscle: "calves", equip: ["machine","barbell","dumbbell","smith"], variants: ["Standing","Seated","Donkey","Single-Leg"],
    keys: ["set the balls of the feet on the platform","rise onto the toes as high as possible","pause at the top","lower into a full stretch"] },
  { base: "Step-Up", muscle: "quads", equip: ["dumbbell","barbell","bodyweight"], variants: ["","Lateral","Crossover"],
    keys: ["place the whole foot on a sturdy box","drive through the top foot to stand","control the descent","alternate or complete reps per side"] },
  { base: "Overhead Press", muscle: "shoulders", equip: ["barbell","dumbbell","machine","smith","kettlebell"], variants: ["","Seated","Standing","Push","Arnold","Z"],
    keys: ["start with the load at shoulder height","brace the glutes and core","press overhead to lockout","keep the bar path close to the face"] },
  { base: "Lateral Raise", muscle: "shoulders", equip: ["dumbbell","cable","machine","bands"], variants: ["","Leaning","Seated"],
    keys: ["hold the load at the sides with soft elbows","raise out to shoulder height","lead with the elbows, not the hands","lower slowly under control"] },
  { base: "Rear Delt Fly", muscle: "shoulders", equip: ["dumbbell","cable","machine"], variants: ["","Bent-Over","Seated"],
    keys: ["hinge or set the chest pad","open the arms wide with soft elbows","squeeze the rear delts and mid-back","control the return"] },
  { base: "Front Raise", muscle: "shoulders", equip: ["dumbbell","cable","barbell","plate"], variants: [],
    keys: ["hold the load in front of the thighs","raise to shoulder height","avoid swinging or leaning back","lower under control"] },
  { base: "Upright Row", muscle: "shoulders", equip: ["barbell","dumbbell","cable","smith"], variants: [],
    keys: ["grip just outside the hips","pull the load up the body leading with the elbows","stop around chest height","lower under control"] },
  { base: "Biceps Curl", muscle: "biceps", equip: ["barbell","dumbbell","ezbar","cable","machine"], variants: ["","Hammer","Preacher","Incline","Concentration","Spider","Zottman"],
    keys: ["keep the elbows pinned to the sides","curl the load with a controlled squeeze","supinate where applicable at the top","lower slowly to full extension"] },
  { base: "Triceps Extension", muscle: "triceps", equip: ["cable","dumbbell","ezbar","barbell"], variants: ["Overhead","Lying","Rope"],
    keys: ["keep the elbows tucked and pointing forward","extend to full lockout","squeeze the triceps","control the stretch at the bottom"] },
  { base: "Triceps Pushdown", muscle: "triceps", equip: ["cable"], variants: ["Rope","Bar","Single-Arm","V-Bar"],
    keys: ["keep the elbows at the sides","push down to full extension","squeeze the triceps","control the return to ~90°"] },
  { base: "Skullcrusher", muscle: "triceps", equip: ["ezbar","barbell","dumbbell"], variants: [],
    keys: ["lie back with arms vertical","lower the load to the forehead/behind","keep the elbows from flaring","extend back to lockout"] },
  { base: "Wrist Curl", muscle: "forearms", equip: ["barbell","dumbbell","cable"], variants: ["","Reverse"],
    keys: ["rest the forearms on a bench or thighs","curl the wrists through a full range","pause at the top","lower slowly"] },
  { base: "Pullover", muscle: "back", equip: ["dumbbell","cable","machine"], variants: [],
    keys: ["keep a slight elbow bend","lower the load behind the head for a stretch","pull back over the chest","keep the ribs down"] },
];

// Enumerate resistance families.
for (const f of families) {
  const variants = f.variants ?? [""];
  const angles = f.angles ?? [""];
  const equips = f.equip ?? [""];
  for (const v of variants) {
    for (const a of angles) {
      for (const e of equips) {
        const label = EQUIP_LABEL[e] ?? "";
        const parts = [a, v, label, f.base].filter(Boolean);
        const name = parts.join(" ");
        const cat = f.base === "Squat" || f.base === "Deadlift" || f.base === "Bench Press" ? "resistance" : "resistance";
        add(name, cat, f.muscle, e || "bodyweight", f.keys);
      }
    }
  }
  // Single-arm / single-leg dumbbell & cable variants for applicable families.
  if (["Row","Lateral Raise","Biceps Curl","Triceps Pushdown","Overhead Press","Front Raise","Chest Fly"].includes(f.base)) {
    for (const e of f.equip.filter((x) => x === "dumbbell" || x === "cable")) {
      add(`Single-Arm ${EQUIP_LABEL[e]} ${f.base}`, "resistance", f.muscle, e, f.keys);
    }
  }
}

// ---- Core --------------------------------------------------------------------
const core = [
  ["Plank","hold a straight line on the forearms","brace the abs and glutes","don't let the hips sag or pike","breathe steadily"],
  ["Side Plank","stack the feet and prop on one forearm","lift the hips to a straight line","hold without rotating","switch sides"],
  ["Crunch","lie back with knees bent","curl the shoulders off the floor","exhale and squeeze the abs","lower under control"],
  ["Cable Crunch","kneel holding the rope by the head","crunch down flexing the spine","squeeze the abs hard","control the return"],
  ["Hanging Leg Raise","hang from a bar","raise straight legs to hip height or above","avoid swinging","lower under control"],
  ["Hanging Knee Raise","hang from a bar","raise the knees toward the chest","curl the pelvis up","lower slowly"],
  ["Russian Twist","sit leaning back with feet up","rotate the torso side to side","keep the chest tall","move under control"],
  ["Ab Wheel Rollout","kneel gripping the wheel","roll out keeping the core braced","go only as far as you can control","pull back with the abs"],
  ["Sit-up","lie back with knees bent","curl all the way up","control the descent","avoid pulling the neck"],
  ["V-up","lie flat, arms overhead","lift legs and torso to meet","touch toward the toes","lower without arching"],
  ["Bicycle Crunch","lie back hands by the head","bring opposite elbow to knee","extend the other leg","alternate under control"],
  ["Dead Bug","lie on the back, arms up, knees at 90°","lower opposite arm and leg","keep the low back flat","alternate slowly"],
  ["Bird Dog","start on hands and knees","extend opposite arm and leg","keep the hips level","return and switch"],
  ["Leg Raise","lie flat with legs straight","raise the legs to vertical","keep the low back down","lower slowly"],
  ["Flutter Kick","lie flat, legs extended","make small rapid up-down kicks","keep the core braced","breathe steadily"],
  ["Hollow Hold","lie flat and lift shoulders and legs","press the low back into the floor","hold the hollow position","breathe shallowly"],
  ["Pallof Press","stand side-on to a cable","press the handle straight out","resist the rotation","return under control"],
  ["Cable Woodchopper","set the cable high or low","rotate and pull across the body","pivot the back foot","control the return"],
  ["Dragon Flag","lie on a bench gripping behind the head","lift the body to near-vertical","lower as one rigid unit","keep the core braced"],
  ["Toe Touch","lie flat with legs vertical","reach the hands to the toes","crunch the upper abs","lower slowly"],
];
for (const [name, ...keys] of core) {
  const equip = name.startsWith("Cable") ? "cable" : name.includes("Hanging") ? "bodyweight" : name.includes("Ab Wheel") ? "machine" : "bodyweight";
  add(name, "core", "core", equip, keys);
}

// ---- Cardio ------------------------------------------------------------------
const cardioMachines = ["Treadmill","Stationary Bike","Rowing Machine","Elliptical","Stair Climber","Ski Erg","Air Bike","Arc Trainer","Recumbent Bike","Spin Bike","Jacob's Ladder","VersaClimber"];
const cardioModes = ["Steady-State","Intervals","Sprints","Tempo","HIIT","LISS","Pyramid"];
for (const m of cardioMachines) {
  for (const mode of cardioModes) {
    add(`${m} ${mode}`, "cardio", "full_body", "machine",
      ["set a sustainable starting effort","hold posture tall and relaxed","match the pace to the target zone","cool down gradually"]);
  }
}
const cardioFree = [
  ["Running","full_body"],["Jogging","full_body"],["Sprinting","full_body"],["Incline Walking","full_body"],
  ["Trail Running","full_body"],["Hill Sprints","full_body"],["Freestyle Swimming","full_body"],["Breaststroke Swimming","full_body"],
  ["Backstroke Swimming","full_body"],["Cycling","full_body"],["Jump Rope","calves"],["Double-Under Jump Rope","calves"],
  ["Criss-Cross Jump Rope","calves"],["Shadow Boxing","full_body"],["Stair Running","quads"],["Rowing Sprints","full_body"],
  ["Nordic Walking","full_body"],["Speed Skating","quads"],["Boxing Bag Work","full_body"],["Marching in Place","full_body"],
];
for (const [name, muscle] of cardioFree) {
  add(name, "cardio", muscle, "bodyweight",
    ["warm up before working hard","keep a rhythm you can sustain","stay tall and relaxed","control your breathing"]);
}

// ---- Plyometric --------------------------------------------------------------
const plyo = [
  "Box Jump","Depth Jump","Broad Jump","Tuck Jump","Squat Jump","Split-Squat Jump","Jumping Lunge","Lateral Bound",
  "Skater Jump","Pogo Hop","Single-Leg Hop","Bounding","Plyo Push-up","Clap Push-up","Hurdle Hop","Ankle Hop",
  "Scissor Jump","Star Jump","Knee Tuck Jump","Depth Drop","Box Step-off","Lateral Box Jump","Broad Jump to Sprint",
  "Rebound Box Jump","Continuous Long Jump","Single-Leg Box Jump","Vertical Jump","Seated Box Jump",
];
for (const name of plyo) {
  add(name, "plyometric", name.includes("Push-up") ? "chest" : "quads", "bodyweight",
    ["land softly through the whole foot","absorb force with bent knees and hips","reset fully between reps","stay explosive but controlled"]);
}
const mbThrows = ["Medicine Ball Slam","Medicine Ball Chest Pass","Medicine Ball Rotational Throw","Medicine Ball Overhead Throw","Medicine Ball Scoop Toss","Medicine Ball Wall Ball","Medicine Ball Side Throw","Medicine Ball Chest Pass to Wall"];
for (const name of mbThrows) {
  add(name, "plyometric", "full_body", "machine",
    ["brace the core before each throw","drive force from the hips and legs","throw explosively","reset your stance between reps"]);
}

// ---- Olympic -----------------------------------------------------------------
const oly = [
  "Power Clean","Hang Clean","Full Clean","Muscle Clean","Power Snatch","Hang Snatch","Full Snatch","Muscle Snatch",
  "Clean and Jerk","Push Jerk","Split Jerk","Power Jerk","Clean High Pull","Snatch High Pull","Clean Pull","Snatch Pull",
  "Overhead Squat","Snatch Balance","Clean Deadlift","Snatch Deadlift","Dumbbell Snatch","Dumbbell Clean","Kettlebell Snatch",
  "Kettlebell Clean","Kettlebell Clean and Jerk","Hang Power Clean","Hang Power Snatch","Behind-the-Neck Jerk",
];
for (const name of oly) {
  const equip = name.startsWith("Dumbbell") ? "dumbbell" : name.startsWith("Kettlebell") ? "kettlebell" : "barbell";
  add(name, "olympic", "full_body", equip,
    ["start over mid-foot with a flat back","extend the hips and knees explosively","pull under and receive in a stable position","stand to full lockout under control"]);
}

// ---- Conditioning / functional ----------------------------------------------
const cond = [
  ["Russian Kettlebell Swing","glutes","kettlebell"],["American Kettlebell Swing","glutes","kettlebell"],
  ["Kettlebell Goblet Squat","quads","kettlebell"],["Kettlebell Turkish Get-up","full_body","kettlebell"],
  ["Kettlebell Windmill","core","kettlebell"],["Kettlebell Halo","shoulders","kettlebell"],
  ["Sled Push","quads","machine"],["Sled Pull","back","machine"],["Sled Drag","quads","machine"],
  ["Battle Rope Waves","shoulders","machine"],["Battle Rope Slams","full_body","machine"],["Battle Rope Circles","shoulders","machine"],
  ["Farmer's Carry","full_body","dumbbell"],["Suitcase Carry","core","dumbbell"],["Overhead Carry","shoulders","dumbbell"],
  ["Yoke Walk","full_body","machine"],["Sandbag Carry","full_body","machine"],["Sandbag Clean","full_body","machine"],
  ["Atlas Stone Lift","full_body","machine"],["Tire Flip","full_body","machine"],["Wall Ball","quads","machine"],
  ["Barbell Thruster","full_body","barbell"],["Dumbbell Thruster","full_body","dumbbell"],["Kettlebell Thruster","full_body","kettlebell"],
  ["Devil's Press","full_body","dumbbell"],["Man Maker","full_body","dumbbell"],["Bear Crawl","full_body","bodyweight"],
  ["Crab Walk","full_body","bodyweight"],["Burpee","full_body","bodyweight"],["Burpee Box Jump","full_body","bodyweight"],
  ["Mountain Climber","core","bodyweight"],["Kettlebell Snatch","full_body","kettlebell"],["Kettlebell Clean and Press","full_body","kettlebell"],
];
for (const [name, muscle, equip] of cond) {
  add(name, "conditioning", muscle, equip,
    ["brace and set a strong position","move explosively but stay in control","keep a steady breathing rhythm","maintain form as fatigue builds"]);
}

// ---- Mobility / stretching ---------------------------------------------------
const areas = ["Hip Flexor","Hamstring","Quad","Glute","Adductor","Calf","Chest","Lat","Shoulder","Thoracic Spine","Neck","Wrist","Ankle","Lower Back"];
const mobTypes = ["Static Stretch","Dynamic Stretch","Foam Roll","Band Mobilization","PNF Stretch"];
for (const area of areas) {
  for (const t of mobTypes) {
    const equip = t === "Foam Roll" ? "machine" : t === "Band Mobilization" ? "bands" : "bodyweight";
    add(`${area} ${t}`, "mobility", "full_body", equip,
      ["move into the position slowly","find a mild-to-moderate tension, never pain","hold or move rhythmically as prescribed","breathe and relax into range"]);
  }
}
const yoga = ["Downward Dog","Cobra Stretch","Child's Pose","Pigeon Pose","World's Greatest Stretch","Couch Stretch","90/90 Hip Switch","Cat-Cow","Thread the Needle","Deep Squat Hold","Wall Slides","Scapular Pull-up","Hip Airplane","Ankle Rocks"];
for (const name of yoga) {
  add(name, "mobility", "full_body", "bodyweight",
    ["ease into the position","keep the spine long","breathe slowly and deeply","back off if you feel sharp pain"]);
}

// ---- Extra curated resistance movements (grouped, shared key points) ---------
const extraGroups = [
  { cat: "resistance", muscle: "chest", equip: "machine", keys: ["set the seat so handles align with the mid-chest","press smoothly to lockout","squeeze the chest","control the return"],
    names: ["Pec Deck","Chest Press Machine","Incline Chest Press Machine","Reverse Pec Deck"] },
  { cat: "resistance", muscle: "shoulders", equip: "machine", keys: ["set the seat height","press or raise through a full range","squeeze the target muscle","control the return"],
    names: ["Shoulder Press Machine","Lateral Raise Machine","Cable Rear Delt Row"] },
  { cat: "resistance", muscle: "back", equip: "machine", keys: ["set the chest pad or thigh pad","pull to a full contraction","drive the elbows back/down","control the stretch"],
    names: ["Seated Row Machine","Chest-Supported Machine Row","Assisted Pull-up Machine","Straight-Arm Pulldown","Behind-the-Neck Pulldown","Single-Arm Lat Pulldown","Wide-Grip Cable Row","Close-Grip Cable Row"] },
  { cat: "resistance", muscle: "triceps", equip: "machine", keys: ["keep the elbows fixed","extend to lockout","squeeze the triceps","control the return"],
    names: ["Assisted Dip Machine","Triceps Dip Machine","Reverse-Grip Pushdown","Tate Press","JM Press","California Press"] },
  { cat: "resistance", muscle: "biceps", equip: "cable", keys: ["keep the elbows pinned","curl to a strong contraction","supinate where possible","lower slowly"],
    names: ["Cable Hammer Curl","Rope Hammer Curl","Bayesian Cable Curl","Drag Curl","Cross-Body Hammer Curl","Preacher Curl Machine"] },
  { cat: "resistance", muscle: "glutes", equip: "machine", keys: ["set the pad and brace","drive through to full hip/leg extension","squeeze the glutes","control the return"],
    names: ["Hip Abduction Machine","Hip Adduction Machine","Glute Kickback Machine","Cable Kickback","Standing Cable Hip Abduction","Standing Cable Hip Adduction","Cable Pull-Through","Frog Pump","Donkey Kick","Standing Glute Kickback"] },
  { cat: "resistance", muscle: "hamstrings", equip: "bodyweight", keys: ["anchor or set up as prescribed","control the lengthening under tension","keep the hips and spine neutral","reverse the movement smoothly"],
    names: ["Good Morning","Back Extension","45-Degree Hyperextension","Reverse Hyperextension","Glute-Ham Raise","Reverse Nordic Curl"] },
  { cat: "resistance", muscle: "quads", equip: "bodyweight", keys: ["set a stable base","descend under control to the target depth","keep the knees tracking the toes","drive back up"],
    names: ["Sissy Squat","Cossack Squat","Pistol Squat","Shrimp Squat","Wall Sit","Spanish Squat","Heel-Elevated Goblet Squat","Belt Squat"] },
  { cat: "resistance", muscle: "core", equip: "bodyweight", keys: ["brace hard and keep a neutral spine","resist the load or gravity","hold or move as prescribed","breathe steadily"],
    names: ["Copenhagen Plank","Standing Cable Crunch","Weighted Plank","Reverse Crunch","Jefferson Curl","Landmine 180","Standing Oblique Crunch"] },
  { cat: "resistance", muscle: "back", equip: "barbell", keys: ["set the landmine and grip firmly","drive from the legs and hips where needed","complete the pull/press to full range","control the return"],
    names: ["Landmine Press","Landmine Row","Landmine Squat","Landmine Romanian Deadlift","Landmine Lateral Raise","Landmine Reverse Lunge","Landmine Thruster","Meadows Row"] },
  { cat: "resistance", muscle: "back", equip: "bodyweight", keys: ["set the body angle to scale difficulty","pull the chest to the bar/handles","squeeze the shoulder blades","lower under control"],
    names: ["Inverted Row","Ring Row","TRX Row","Australian Pull-up","Seal Row","Kroc Row"] },
  { cat: "resistance", muscle: "triceps", equip: "bodyweight", keys: ["support the bodyweight with locked shoulders","lower to a comfortable stretch","press back to lockout","keep the movement controlled"],
    names: ["Parallel Bar Dip","Bench Dip","Ring Dip","Weighted Dip","Straight-Bar Dip"] },
  { cat: "resistance", muscle: "shoulders", equip: "dumbbell", keys: ["control light loads through a full arc","keep the shoulders down and back","pause at the top","lower slowly"],
    names: ["Bradford Press","Cuban Press","Powell Raise","Y-Raise","W-Raise","Scaption Raise","Incline Rear Delt Raise"] },
  { cat: "resistance", muscle: "forearms", equip: "dumbbell", keys: ["grip firmly and keep the wrist aligned","work through a full range or hold","squeeze hard","control the lowering"],
    names: ["Farmer's Hold","Plate Pinch","Wrist Roller","Barbell Reverse Curl","Dumbbell Reverse Curl","EZ-Bar Reverse Curl","Behind-the-Back Wrist Curl","Fat-Grip Hold"] },
  { cat: "resistance", muscle: "neck", equip: "machine", keys: ["move slowly through a small range","avoid jerking","use light resistance","control both directions"],
    names: ["Neck Flexion","Neck Extension","Neck Lateral Flexion","Neck Harness Extension"] },
  { cat: "resistance", muscle: "adductors", equip: "bands", keys: ["set the band tension","move against resistance through a full range","keep the hips level","control the return"],
    names: ["Banded Lateral Walk","Banded Monster Walk","Clamshell","Fire Hydrant"] },
];
for (const g of extraGroups) {
  for (const n of g.names) add(n, g.cat, g.muscle, g.equip, g.keys);
}

// Band variants for common movements.
const bandBases = [
  ["Resistance Band Chest Press","resistance","chest"],["Resistance Band Row","resistance","back"],
  ["Resistance Band Squat","resistance","quads"],["Resistance Band Deadlift","resistance","hamstrings"],
  ["Resistance Band Overhead Press","resistance","shoulders"],["Resistance Band Lateral Raise","resistance","shoulders"],
  ["Resistance Band Biceps Curl","resistance","biceps"],["Resistance Band Triceps Pushdown","resistance","triceps"],
  ["Resistance Band Pull-Apart","resistance","shoulders"],["Resistance Band Good Morning","resistance","hamstrings"],
  ["Resistance Band Hip Thrust","resistance","glutes"],["Resistance Band Woodchop","core","core"],
  ["Resistance Band Face Pull","resistance","shoulders"],["Resistance Band Lat Pulldown","resistance","back"],
];
for (const [n, cat, m] of bandBases) {
  add(n, cat, m, "bands", ["anchor the band securely","take up tension before the first rep","move through a full range","control the band on the way back"]);
}

// Tempo / paused variants of the primary compounds (barbell + dumbbell only).
for (const [base, muscle] of [["Back Squat","quads"],["Barbell Bench Press","chest"],["Conventional Deadlift","hamstrings"],["Barbell Row","back"],["Overhead Press","shoulders"],["Front Squat","quads"],["Romanian Deadlift","hamstrings"]]) {
  for (const mod of ["Tempo","Paused","1.5-Rep"]) {
    add(`${mod} ${base}`, "resistance", muscle, "barbell", ["use a lighter load to own the variation","control the prescribed tempo/pause","keep tension on the target muscle","maintain strict positions"]);
  }
}

// Final curated top-up (distinct movements). add() dedupes any collisions.
const extraFinal = [
  ["Svend Press","resistance","chest","plate"],["Floor Press","resistance","chest","barbell"],
  ["Larsen Press","resistance","chest","barbell"],["Guillotine Press","resistance","chest","barbell"],
  ["Standing Cable Chest Press","resistance","chest","cable"],["Half-Kneeling Cable Press","resistance","chest","cable"],
  ["Nordic Hamstring Curl","resistance","hamstrings","bodyweight"],["Scapular Pull-up","resistance","back","bodyweight"],
  ["Dead Hang","mobility","back","bodyweight"],["Rack Pull","resistance","back","barbell"],
  ["Reverse-Grip Bent-Over Row","resistance","back","barbell"],["Chest-Supported T-Bar Row","resistance","back","machine"],
  ["Zercher Carry","conditioning","full_body","barbell"],["Tall-Kneeling Overhead Press","resistance","shoulders","barbell"],
  ["Cable Y-Raise","resistance","shoulders","cable"],["Seated Dumbbell Curl","resistance","biceps","dumbbell"],
  ["Standing Dumbbell Curl","resistance","biceps","dumbbell"],["Kneeling Cable Crunch","core","core","cable"],
  ["Glute Bridge March","resistance","glutes","bodyweight"],["Single-Leg Calf Raise","resistance","calves","bodyweight"],
  ["Standing Calf Raise Bodyweight","resistance","calves","bodyweight"],["Prowler Sprint","conditioning","quads","machine"],
  ["Incline Treadmill Sprint","cardio","full_body","machine"],["Assault Bike Sprint","cardio","full_body","machine"],
  ["Kettlebell Figure-8","conditioning","core","kettlebell"],["Kettlebell Around-the-World","conditioning","core","kettlebell"],
];
for (const [n, cat, m, e] of extraFinal) {
  add(n, cat, m, e, ["set up in a strong, stable position","execute the movement through its full range","keep tension on the target area","control the return and reset"]);
}

// ---- Emit SQL ----------------------------------------------------------------
function esc(s) { return s.replace(/'/g, "''"); }
function yt(name) { return `https://www.youtube.com/results?search_query=${encodeURIComponent(name + " proper form")}`; }

const values = rows.map((r) =>
  `  (gen_random_uuid(), '${esc(r.name)}', '${r.category}', '${r.muscleGroup}', ${r.equipment ? `'${r.equipment}'` : "NULL"}, '${esc(r.instructions)}', '${esc(yt(r.name))}')`
).join(",\n");

const sql = `-- Expanded exercise library (${rows.length} exercises). Generated by
-- scripts/generate-library.mjs — do not hand-edit; re-run the generator.
--
--   npx prisma db execute --file prisma/migrations/expand_library_800.sql

ALTER TABLE public."LibraryExercise" ADD COLUMN IF NOT EXISTS "instructions" text;
ALTER TABLE public."LibraryExercise" ADD COLUMN IF NOT EXISTS "videoUrl" text;

INSERT INTO public."LibraryExercise" ("id", "name", "category", "muscleGroup", "equipment", "instructions", "videoUrl") VALUES
${values}
ON CONFLICT ("name") DO UPDATE SET
  "category" = EXCLUDED."category",
  "muscleGroup" = EXCLUDED."muscleGroup",
  "equipment" = COALESCE(public."LibraryExercise"."equipment", EXCLUDED."equipment"),
  "instructions" = COALESCE(public."LibraryExercise"."instructions", EXCLUDED."instructions"),
  "videoUrl" = COALESCE(public."LibraryExercise"."videoUrl", EXCLUDED."videoUrl");

-- Backfill any pre-existing rows missing the now-mandatory fields, then enforce.
UPDATE public."LibraryExercise" SET "instructions" = 'Perform with controlled, full-range form.' WHERE "instructions" IS NULL;
UPDATE public."LibraryExercise" SET "category" = 'resistance' WHERE "category" IS NULL;
UPDATE public."LibraryExercise" SET "muscleGroup" = 'full_body' WHERE "muscleGroup" IS NULL;
ALTER TABLE public."LibraryExercise" ALTER COLUMN "instructions" SET NOT NULL;
ALTER TABLE public."LibraryExercise" ALTER COLUMN "category" SET NOT NULL;
ALTER TABLE public."LibraryExercise" ALTER COLUMN "muscleGroup" SET NOT NULL;
`;

writeFileSync("prisma/migrations/expand_library_800.sql", sql);
console.log(`Generated ${rows.length} exercises → prisma/migrations/expand_library_800.sql`);

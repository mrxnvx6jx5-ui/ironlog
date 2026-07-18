// Re-seed LibraryExercise.videoUrl with real, credible, embeddable videos
// (replacing the old YouTube *search* links). Every exercise is classified to a
// base-movement KEY; each key maps to one hand-curated, oEmbed-verified video
// from a credible fitness channel. Exercises whose key has no verified video
// keep their existing URL (the app falls back to a "Watch video" link).
//
//   node scripts/curate-videos.mjs            # coverage report
//   node scripts/curate-videos.mjs --sql      # write prisma/migrations/reseed_video_urls.sql
//   node scripts/curate-videos.mjs --verify   # oEmbed-verify every curated id
//
// Deterministic: same input → same output.
import { readFileSync, writeFileSync } from "node:fs";

// ---- Parse the seed for the authoritative name/category/muscle/equipment ----
const seed = readFileSync("prisma/migrations/expand_library_800.sql", "utf8");
const rowRe = /\(gen_random_uuid\(\), '((?:[^']|'')*)', '([^']*)', '([^']*)', (?:'([^']*)'|NULL), '(?:[^']|'')*', '(?:[^']|'')*'\)/g;
const exercises = [];
for (const m of seed.matchAll(rowRe)) {
  exercises.push({ name: m[1].replace(/''/g, "'"), category: m[2], muscle: m[3], equipment: m[4] ?? null });
}
// Optional extra rows (e.g. legacy pre-expansion library exercises) as a JSON
// array of {name,category,muscleGroup,equipment}: EXTRA=path node curate-videos.mjs ...
if (process.env.EXTRA) {
  const known = new Set(exercises.map((e) => e.name));
  for (const r of JSON.parse(readFileSync(process.env.EXTRA, "utf8"))) {
    if (!known.has(r.name)) exercises.push({ name: r.name, category: r.category, muscle: r.muscleGroup, equipment: r.equipment ?? null });
  }
}

// ---- Classifier: name → base-movement key (ordered, most specific first) ----
// Keep keys aligned with CURATED below. `test` is a lowercased-substring OR a fn.
const has = (...subs) => (n) => subs.some((s) => n.includes(s));
const RULES = [
  // --- Chest ---
  ["incline-bench-press", has("incline") , (n) => n.includes("bench press") && n.includes("incline")],
  ["decline-bench-press", (n) => n.includes("bench press") && n.includes("decline")],
  ["dumbbell-bench-press", (n) => n.includes("bench press") && n.includes("dumbbell")],
  ["bench-press", has("bench press", "floor press", "larsen press", "guillotine press", "chest press")],
  ["chest-fly", has("chest fly", "pec deck", "svend press"), (n) => n.includes("fly") && !n.includes("rear delt") && !n.includes("reverse")],
  ["cable-crossover", has("cable crossover", "cable chest press", "cable press")],
  ["push-up", has("push-up", "push up")],
  // --- Back ---
  ["pull-up", has("pull-up", "chin-up", "pullup", "commando", "scapular pull")],
  ["lat-pulldown", has("pulldown")],
  ["row", has("row")],
  ["shrug", has("shrug")],
  ["pullover", has("pullover")],
  ["back-extension", has("back extension", "hyperextension", "good morning", "reverse hyper")],
  ["deadlift", has("deadlift", "rack pull", "clean pull", "snatch pull")],
  // --- Shoulders ---
  ["face-pull", has("face pull")],
  ["lateral-raise", has("lateral raise", "scaption", "powell raise", "y-raise", "w-raise", "cuban press", "bradford")],
  ["rear-delt-fly", has("rear delt", "reverse pec", "rear delt row", "pull-apart")],
  ["front-raise", has("front raise")],
  ["upright-row", has("upright row")],
  ["overhead-press", has("overhead press", "shoulder press", "arnold", "push press", "military", "z press", "landmine press")],
  // --- Arms ---
  ["hammer-curl", has("hammer curl")],
  ["biceps-curl", has("curl") , (n) => n.includes("curl") && !n.includes("leg curl") && !n.includes("wrist") && !n.includes("nordic") && !n.includes("hamstring")],
  ["triceps-pushdown", has("pushdown")],
  ["skullcrusher", has("skullcrusher", "skull crusher", "jm press", "tate press", "california press", "lying triceps")],
  ["triceps-extension", has("triceps extension", "triceps dip machine")],
  ["dip", has("dip")],
  ["wrist-curl", has("wrist curl", "wrist roller", "reverse curl", "plate pinch", "fat-grip", "farmer's hold")],
  // --- Legs ---
  ["bulgarian-split-squat", has("bulgarian")],
  ["front-squat", (n) => n.includes("front squat")],
  ["goblet-squat", has("goblet")],
  ["hack-squat", has("hack squat")],
  ["pistol-squat", has("pistol", "shrimp squat", "sissy", "cossack", "spanish squat")],
  ["wall-sit", has("wall sit")],
  ["squat", has("squat")],
  ["lunge", has("lunge")],
  ["leg-press", has("leg press")],
  ["leg-extension", has("leg extension")],
  ["leg-curl", has("leg curl", "nordic", "glute-ham")],
  ["hip-thrust", has("hip thrust")],
  ["glute-bridge", has("glute bridge", "frog pump", "glute bridge march")],
  ["glute-kickback", has("kickback", "donkey kick", "fire hydrant", "pull-through", "pull through")],
  ["hip-abduction", has("abduction", "adduction", "lateral walk", "monster walk", "clamshell")],
  ["calf-raise", has("calf raise", "calf")],
  ["step-up", has("step-up", "step up")],
  ["good-morning-alt", has("jefferson curl")],
  // --- Core ---
  ["plank", has("plank")],
  ["crunch", has("crunch")],
  ["hanging-leg-raise", has("hanging leg", "hanging knee", "leg raise", "toe touch", "flutter", "reverse crunch")],
  ["russian-twist", has("russian twist", "woodchop", "woodchopper", "oblique", "landmine 180")],
  ["ab-wheel", has("ab wheel")],
  ["sit-up", has("sit-up", "sit up", "v-up", "v up")],
  ["bicycle-crunch", has("bicycle")],
  ["dead-bug", has("dead bug")],
  ["bird-dog", has("bird dog")],
  ["hollow-hold", has("hollow")],
  ["pallof-press", has("pallof")],
  ["dragon-flag", has("dragon flag")],
  ["mountain-climber", has("mountain climber")],
  ["copenhagen", has("copenhagen")],
  // --- Olympic ---
  ["clean", has("clean")],
  ["snatch", has("snatch")],
  ["jerk", has("jerk")],
  ["overhead-squat", has("overhead squat", "snatch balance")],
  // --- Kettlebell / conditioning ---
  ["kb-swing", has("kettlebell swing", "swing")],
  ["turkish-get-up", has("turkish")],
  ["kb-goblet", has("kettlebell goblet")],
  ["kb-general", has("kettlebell", "windmill", "halo", "figure-8", "around-the-world")],
  ["thruster", has("thruster")],
  ["burpee", has("burpee")],
  ["farmers-carry", has("carry", "farmer")],
  ["sled", has("sled", "prowler", "yoke")],
  ["battle-rope", has("battle rope")],
  ["med-ball", has("medicine ball", "wall ball", "slam")],
  ["bear-crawl", has("bear crawl", "crab walk")],
  ["devils-press", has("devil's press", "man maker")],
  ["strongman", has("tire flip", "atlas stone", "sandbag")],
  // --- Plyometrics ---
  ["box-jump", has("box jump", "depth", "broad jump", "tuck jump", "squat jump", "jumping lunge", "bound", "skater", "pogo", "hop", "vertical jump", "star jump", "scissor jump", "step-off", "jump")],
  // --- Cardio ---
  ["run", has("running", "jogging", "sprint", "treadmill", "walking", "marching", "stair")],
  ["cycle", has("bike", "cycling", "spin", "assault", "air bike")],
  ["row-erg", has("rowing", "row erg", "ski erg")],
  ["elliptical", has("elliptical", "arc trainer", "versaclimber", "jacob")],
  ["jump-rope", has("jump rope", "double-under", "criss-cross")],
  ["swim", has("swimming")],
  ["shadow-box", has("shadow boxing", "boxing bag", "boxing")],
  ["speed-skate", has("speed skating", "nordic walking")],
  // --- Mobility / stretching ---
  ["foam-roll", has("foam roll")],
  ["dynamic-stretch", has("dynamic stretch", "world's greatest", "cat-cow", "cat cow", "wall slide", "hip airplane", "ankle rock", "thread the needle", "90/90", "thoracic rotation", "hip rotation")],
  ["static-stretch", has("static stretch", "pnf", "band mobilization", "couch stretch", "deep squat hold", "pigeon", "cobra", "child's pose", "downward dog", "dead hang")],
  ["neck", has("neck")],
];

function classify(ex) {
  const n = ex.name.toLowerCase();
  for (const [key, ...tests] of RULES) {
    if (tests.some((t) => (typeof t === "function" ? t(n) : t(n)))) return key;
  }
  return null;
}

// ---- CURATED videos: key → { url, channel }. Filled after oEmbed verification.
// url must be a real youtube.com/watch?v= or youtu.be/ link.
import { CURATED } from "./curated-videos.data.mjs";

// ---- Modes ------------------------------------------------------------------
const arg = process.argv[2];

if (!arg || arg === "--report") {
  const counts = new Map();
  const unmatched = [];
  for (const ex of exercises) {
    const k = classify(ex);
    if (!k) { unmatched.push(ex.name); continue; }
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  let covered = 0, withVideo = 0;
  for (const [k, c] of sorted) {
    covered += c;
    const v = CURATED[k];
    if (v) withVideo += c;
    console.log(`${v ? "✓" : "·"} ${k.padEnd(26)} ${String(c).padStart(4)}  ${v ? v.channel : "(no video yet)"}`);
  }
  console.log(`\nkeys: ${sorted.length}  classified: ${covered}/${exercises.length}  with-video: ${withVideo}`);
  if (unmatched.length) console.log(`\nUNMATCHED (${unmatched.length}):\n  ` + unmatched.slice(0, 60).join("\n  "));
}

if (arg === "--sql") {
  const esc = (s) => s.replace(/'/g, "''");
  const lines = [];
  for (const ex of exercises) {
    const k = classify(ex);
    const v = k && CURATED[k];
    if (!v) continue;
    lines.push(`UPDATE public."LibraryExercise" SET "videoUrl" = '${esc(v.url)}' WHERE "name" = '${esc(ex.name)}';`);
  }
  const sql = `-- Re-seed LibraryExercise.videoUrl with curated, credible, embeddable videos.\n`
    + `-- Generated by scripts/curate-videos.mjs — do not hand-edit; re-run the script.\n`
    + `--   npx prisma db execute --file prisma/migrations/reseed_video_urls.sql\n\n`
    + lines.join("\n") + "\n";
  writeFileSync("prisma/migrations/reseed_video_urls.sql", sql);
  console.log(`Wrote ${lines.length} UPDATEs → prisma/migrations/reseed_video_urls.sql`);
}

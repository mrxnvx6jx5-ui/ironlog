/**
 * Travel mode: finding a library exercise you can actually do with the kit in
 * front of you.
 *
 * The premise is that the programmed equipment is the thing you haven't got —
 * a hotel gym with dumbbells and a leg press, no barbell. So a substitute is
 * ranked on two questions, in order: does it train the same movement, and how
 * likely is it to be there. Candidates needing the very equipment that's
 * missing are dropped rather than demoted, because offering "Front Barbell
 * Squat" to someone without a barbell is noise.
 *
 * Matching leans on the library's naming, which is machine-generated as
 * `[Variant] [Equipment] [Base]` (see scripts/generate-library.mjs) — so the
 * movement is recoverable from the name, and the muscle group and category
 * come off the row itself. Nothing here touches React or the database.
 */

import { EQUIPMENT_LABELS, titleCase, type Exercise } from "@/lib/workout/session-view";

/** A library row as the client holds it (GET /api/library). */
export type LibraryItem = {
  id: string;
  name: string;
  category: string;
  muscleGroup: string;
  equipment: string | null;
};

/** The programmed exercise we're finding a stand-in for. */
export type ProgrammedExercise = {
  /** The library row it came from, so it can be excluded from its own list. */
  libraryExerciseId?: string | null;
  name: string;
  category?: string | null;
  muscleGroup?: string | null;
  equipment?: string | null;
};

/**
 * How likely a piece of kit is to be wherever you're training. Lower is more
 * portable — bodyweight is always with you, a trap bar almost never is. Used
 * to order substitutes, so the first suggestion is the one most likely to be
 * possible.
 */
export const TRAVEL_TIER: Record<string, number> = {
  bodyweight: 0,
  bands: 1,
  dumbbell: 2,
  kettlebell: 2,
  machine: 3,
  cable: 3,
  smith: 3,
  plate: 3,
  barbell: 4,
  ezbar: 4,
  ez_bar: 4,
  trapbar: 4,
};

/** Unknown kit sits mid-table: not assumed portable, not assumed absent. */
export const travelTier = (equipment: string | null | undefined): number =>
  TRAVEL_TIER[(equipment ?? "").toLowerCase()] ?? 3;

/**
 * Movement patterns, matched against the exercise name. Order is significant
 * and load-bearing: "Leg Curl" must be caught before "Curl", "Upright Row"
 * before "Row", and "Bulgarian Split Squat" before "Squat" — the first rule
 * that matches wins, so the specific ones come first.
 */
const PATTERNS: Array<[pattern: string, test: RegExp]> = [
  ["leg-press", /\bleg press\b/],
  ["leg-extension", /\bleg extension\b/],
  ["leg-curl", /\b(leg curl|hamstring curl|nordic)\b/],
  ["calf-raise", /\bcalf raise\b/],
  ["hip-hinge", /\b(deadlift|good ?morning|back extension|hyperextension|rdl)\b/],
  ["hip-bridge", /\b(hip thrust|glute bridge)\b/],
  // Split squats and step-ups are lunge mechanics, so they're claimed here
  // before the plain "squat" rule can take them.
  ["lunge", /\b(lunge|split squat|step ?-?up)\b/],
  ["squat", /\bsquat\b/],
  ["vertical-pull", /\b(pulldown|pull ?-?ups?|chin ?-?ups?|pullover)\b/],
  // The generator splices the equipment into the middle of a name, so a
  // two-word movement isn't always adjacent ("Upright Barbell Row").
  ["upright-row", /\bupright\b[\w\s-]*\brow\b/],
  ["shrug", /\bshrug\b/],
  ["horizontal-pull", /\b(row|face pull|rear delt)\b/],
  ["vertical-push", /\b(overhead press|shoulder press|military press|push press|handstand|arnold)\b/],
  ["horizontal-push", /\b(bench press|chest press|push ?-?ups?|floor press|dips?)\b/],
  ["chest-fly", /\b(chest fly|crossover|pec deck)\b/],
  ["lateral-raise", /\b(lateral raise|front raise|rear delt fly)\b/],
  ["wrist-curl", /\bwrist curl\b/],
  ["triceps-extension", /\b(triceps|pushdown|skullcrusher|skull crusher|kickback)\b/],
  ["biceps-curl", /\bcurl\b/],
  ["core", /\b(plank|crunch|sit ?-?ups?|leg raise|ab wheel|dead ?bug|hollow|russian twist|pallof|woodchop|bicycle)\b/],
  ["carry", /\b(carry|farmer)\b/],
];

/**
 * The movement an exercise trains, or null when the name doesn't say. Null
 * never matches null — an unrecognised name falls back to muscle group rather
 * than pairing up with every other unrecognised name.
 */
export function movementPattern(name: string): string | null {
  const n = name.toLowerCase();
  for (const [pattern, test] of PATTERNS) if (test.test(n)) return pattern;
  return null;
}

/** Why a substitute is being offered, strongest first. */
export type MatchKind = "same-movement" | "same-muscle";

export type Alternative = {
  exercise: LibraryItem;
  match: MatchKind;
  /** Human-readable kit, for the dropdown. */
  equipmentLabel: string;
};

export const equipmentLabel = (equipment: string | null | undefined): string =>
  !equipment ? "Unspecified" : EQUIPMENT_LABELS[equipment] ?? titleCase(equipment);

/** Same muscle, or one of the two is a whole-body movement. */
const muscleCompatible = (a: string | null | undefined, b: string) =>
  !a || a === b || a === "full_body" || b === "full_body";

/** Words naming the kit rather than the movement, ignored when judging likeness. */
const KIT_WORDS = new Set([
  "barbell", "dumbbell", "machine", "cable", "smith", "kettlebell", "resistance",
  "band", "bands", "ezbar", "ez", "trapbar", "trap", "bar", "plate", "bodyweight",
]);

/** The movement-describing words of a name ("Back Barbell Squat" → back, squat). */
function movementWords(name: string): Set<string> {
  return new Set(
    name
      .toLowerCase()
      .replace(/[^\w\s-]/g, " ")
      .split(/[\s-]+/)
      .filter((w) => w.length > 0 && !KIT_WORDS.has(w)),
  );
}

/** How much two names describe the same variation, ignoring the kit. */
function likeness(a: Set<string>, b: Set<string>): number {
  let shared = 0;
  for (const w of b) if (a.has(w)) shared += 1;
  return shared;
}

/**
 * A stand-in is given an id derived from the slot it fills, so it is stable
 * across renders and obviously not a database id — nothing can mistake one for
 * a real Exercise row, and anything that leaks one into a query fails loudly
 * rather than writing to the wrong exercise.
 */
export const SWAP_ID_PREFIX = "swap:";
export const swapId = (programmedExerciseId: string) => `${SWAP_ID_PREFIX}${programmedExerciseId}`;
export const isSwapId = (id: string) => id.startsWith(SWAP_ID_PREFIX);

/**
 * A stand-in exercise: the library movement, doing the programmed work.
 *
 * The prescription is inherited — sets, reps, warm-ups, rest — because a
 * substitution changes *what* you do, not *how much*. The load target is
 * deliberately dropped: the programmed weight belongs to the programmed lift,
 * and a dumbbell squat at back-squat weight is not a sensible suggestion.
 */
export function buildStandIn(programmed: Exercise, replacement: LibraryItem): Exercise {
  return {
    id: swapId(programmed.id),
    name: replacement.name,
    libraryExerciseId: replacement.id,
    role: programmed.role,
    sectionId: programmed.sectionId,
    order: programmed.order,
    sets: programmed.sets,
    warmupSets: programmed.warmupSets,
    reps: programmed.reps,
    loadTarget: null,
    restSeconds: programmed.restSeconds,
    supersetGroup: programmed.supersetGroup,
    library: {
      instructions: null,
      videoUrl: null,
      category: replacement.category,
      equipment: replacement.equipment,
      muscleGroup: replacement.muscleGroup,
    },
  };
}

/**
 * The session as it will actually be trained, with each stand-in sitting in the
 * slot of the exercise it replaces.
 *
 * Substitutions live only in the client until the workout is logged — nothing
 * is written to the session when the athlete picks one. That is what keeps a
 * reload clean: an abandoned travel-mode setup leaves no half-swapped session
 * behind, because there was never anything to leave.
 *
 * Position, role and superset membership come from the slot — that's what
 * decides where a block renders — while everything about what to do comes from
 * the stand-in.
 */
export function applySwaps(exercises: Exercise[], standIns: Record<string, Exercise>): Exercise[] {
  if (Object.keys(standIns).length === 0) return exercises;
  return exercises.map((ex) => {
    const standIn = standIns[ex.id];
    if (!standIn) return ex;
    return {
      ...standIn,
      order: ex.order,
      role: ex.role,
      sectionId: ex.sectionId,
      supersetGroup: ex.supersetGroup,
    };
  });
}

/**
 * Substitutes for a programmed exercise, best first.
 *
 * Candidates using the programmed exercise's own equipment are excluded: travel
 * mode exists because that kit is missing, so those are the one thing that
 * can't help. Bodyweight is never excluded on that basis — "you haven't got
 * your bodyweight" is not a case.
 *
 * What survives is then ordered to be *useful in a strange gym*, which is not
 * the same as strictly best-first. Ranking purely by portability returns six
 * bodyweight squats and never mentions the dumbbell rack or the leg press —
 * technically the most-available options, practically useless as a list. So the
 * results are grouped by equipment and interleaved: the best option for each
 * kind of kit first, in order of how likely that kit is to be there, then the
 * second-best of each, and so on. The athlete sees the range of what they could
 * do and picks against what's actually in front of them.
 *
 * Within a kind of kit, the closest thing to what was programmed wins — same
 * movement before merely the same muscle, then the most similar name ("Back
 * Barbell Squat" → "Back Dumbbell Squat" ahead of "Cossack Squat"). Ties break
 * on name, so the same inputs always give the same list.
 */
export function findAlternatives(
  programmed: ProgrammedExercise,
  library: LibraryItem[],
  { limit = 6 }: { limit?: number } = {},
): Alternative[] {
  const pattern = movementPattern(programmed.name);
  const muscle = programmed.muscleGroup ?? null;
  const category = programmed.category ?? null;
  const missingKit = (programmed.equipment ?? "").toLowerCase();
  const excludeKit = missingKit && missingKit !== "bodyweight" ? missingKit : null;
  const programmedName = programmed.name.trim().toLowerCase();
  const programmedWords = movementWords(programmed.name);

  type Scored = { alt: Alternative; rank: number; like: number; extras: number };
  /** Candidates by equipment, so the list can be spread across the kit on hand. */
  const byKit = new Map<string, Scored[]>();

  for (const item of library) {
    if (item.id === programmed.libraryExerciseId) continue;
    if (item.name.trim().toLowerCase() === programmedName) continue;
    if (excludeKit && (item.equipment ?? "").toLowerCase() === excludeKit) continue;
    // A cardio machine is not a stand-in for a squat, and vice versa.
    if (category && item.category !== category) continue;

    const samePattern = pattern !== null && movementPattern(item.name) === pattern;
    const sameMuscle = muscle !== null && muscleCompatible(muscle, item.muscleGroup);

    let match: MatchKind | null = null;
    if (samePattern && muscleCompatible(muscle, item.muscleGroup)) match = "same-movement";
    else if (sameMuscle && muscle !== "full_body") match = "same-muscle";
    if (!match) continue;

    const kit = (item.equipment ?? "").toLowerCase();
    const group = byKit.get(kit) ?? [];
    const words = movementWords(item.name);
    group.push({
      alt: { exercise: item, match, equipmentLabel: equipmentLabel(item.equipment) },
      rank: match === "same-movement" ? 0 : 1,
      like: likeness(programmedWords, words),
      // Qualifiers the programmed exercise doesn't have. Fewer means a plainer
      // variant — "Dumbbell Biceps Curl" rather than "Concentration Dumbbell
      // Biceps Curl" — which is the better default offer.
      extras: [...words].filter((w) => !programmedWords.has(w)).length,
    });
    byKit.set(kit, group);
  }

  const groups = [...byKit.entries()]
    .sort(([a], [b]) => travelTier(a) - travelTier(b) || a.localeCompare(b))
    .map(([, items]) =>
      items.sort(
        (x, y) =>
          x.rank - y.rank ||
          y.like - x.like ||
          x.extras - y.extras ||
          x.alt.exercise.name.localeCompare(y.alt.exercise.name),
      ),
    );

  // Round-robin: one from each kind of kit, then the next from each.
  const out: Alternative[] = [];
  for (let round = 0; out.length < limit; round += 1) {
    let placed = false;
    for (const group of groups) {
      if (round >= group.length) continue;
      out.push(group[round].alt);
      placed = true;
      if (out.length === limit) break;
    }
    if (!placed) break; // every group exhausted
  }
  return out;
}

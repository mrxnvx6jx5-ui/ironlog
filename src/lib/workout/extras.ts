/**
 * Extra work: what to add when the session is going well.
 *
 * Athletes add exercises mid-workout for one of two reasons — they have longer
 * than they expected, or they feel strong and want more. Until now the only way
 * to do that was to scroll the whole library alphabetically, which answers
 * "what exercises exist" when the question is "what should I do *more of*,
 * today". Those are different questions, and the alphabetical list quietly
 * pushes people toward whatever starts with A.
 *
 * So this reads what the session is *for* — which muscles it loads, how hard,
 * with what kit, in which patterns — and ranks the library against that. An
 * extra is worth offering when it extends the session's outcome: more of the
 * emphasis, or the thing that backs it up and hasn't been trained yet. An
 * exercise unrelated to the outcome is not offered at all, because bolting a
 * calf raise onto a bench day is not "training longer", it's a different
 * workout.
 *
 * Two judgement calls are baked in and worth stating:
 *
 *  - Extras are *accessory* work. This runs at the end of a session, on top of
 *    whatever fatigue is already there, so the big barbell compounds are
 *    demoted and the Olympic lifts effectively excluded. Adding a second heavy
 *    squat variant after squats is how people get hurt on a good day.
 *  - The list is spread across muscle groups rather than ranked strictly
 *    best-first. Strict ranking returns six chest movements on a push day,
 *    which is technically correct and useless to choose from.
 *
 * Pure: nothing here touches React or the database. The prescription it returns
 * is what the exercise gets added with, so an extra arrives at sensible volume
 * for the day instead of a hardcoded 3×10.
 */

import { equipmentLabel, movementPattern, type LibraryItem } from "@/lib/workout/substitutions";
import { titleCase } from "@/lib/workout/session-view";
import { isTimedMovement } from "@/lib/workout/duration";

/** An exercise already in the session — the shape the outcome reader needs. */
export type SessionExercise = {
  name: string;
  role?: string | null;
  sets?: number | null;
  reps?: string | null;
  libraryExerciseId?: string | null;
  library?: {
    category?: string | null;
    muscleGroup?: string | null;
    equipment?: string | null;
  } | null;
};

/** How the session's working sets are loaded, inferred from its rep ranges. */
export type Intensity = "strength" | "hypertrophy" | "endurance" | "mixed";

export type MuscleEmphasis = {
  muscleGroup: string;
  /** Share of the session's working volume, 0–1. */
  share: number;
  /** How many exercises train it directly — the "has this been hit yet" signal. */
  directExercises: number;
};

export type SessionOutcome = {
  /** Muscle groups the session trains, largest share first. */
  emphasis: MuscleEmphasis[];
  /** The dominant exercise category (resistance, conditioning, …). */
  modality: string;
  intensity: Intensity;
  /** Equipment already in use, most-used first. */
  equipment: string[];
  /** Movement patterns already trained, so an extra doesn't just repeat one. */
  patterns: string[];
  /** What's already in the session — never suggested back. */
  trained: { libraryExerciseIds: string[]; names: string[] };
  /** One line for the picker header, e.g. "Chest & triceps · hypertrophy". */
  label: string;
};

/** Why an extra is being offered. Drives both the copy and the ordering. */
export type SuggestionKind = "more-volume" | "fills-a-gap" | "finisher" | "mobility";

export type ExtraSuggestion = {
  exercise: LibraryItem;
  kind: SuggestionKind;
  /** Coach-voice explanation of how this serves today's outcome. */
  reason: string;
  /** What to add it with — sets, reps and rest matched to the session. */
  prescription: Prescription;
  /** Ranking score, exposed for tests and debugging rather than display. */
  score: number;
};

export type Prescription = {
  sets: number;
  reps: string;
  restSeconds: number;
  /** Set for movements that are held rather than repeated; reps is "1" there. */
  durationSeconds?: number | null;
};

/**
 * Muscles that work together, so training one is a sensible extension of a
 * session built around the other. Deliberately mechanical rather than
 * anatomical: triceps belong with chest here because they press, not because
 * of where they attach.
 *
 * `core` is absent on purpose — it pairs with everything, and is handled as a
 * finisher rather than as anyone's synergist.
 */
const SYNERGISTS: Record<string, string[]> = {
  chest: ["triceps", "shoulders"],
  shoulders: ["triceps", "chest", "back"],
  triceps: ["chest", "shoulders"],
  back: ["biceps", "forearms", "shoulders"],
  biceps: ["back", "forearms"],
  forearms: ["back", "biceps"],
  quads: ["glutes", "adductors", "calves"],
  hamstrings: ["glutes", "calves"],
  glutes: ["hamstrings", "quads", "adductors"],
  adductors: ["glutes", "quads"],
  calves: ["quads", "hamstrings"],
  neck: ["shoulders"],
};

/** Categories that are always a defensible way to finish, whatever the day. */
const FINISHER_CATEGORIES = new Set(["conditioning", "plyometric", "cardio"]);

/**
 * The heavy patterns. Offered as an extra only reluctantly: these are what the
 * session was built around, and a second one after the fact is fatigue without
 * a plan.
 */
const HEAVY_PATTERNS = new Set(["squat", "hip-hinge", "horizontal-push", "vertical-push"]);

/** A core lift defines the session's purpose more than an accessory does. */
function roleWeight(role: string | null | undefined): number {
  if (role === "warmup") return 0; // warm-ups don't define what a session is for
  if (role === "core") return 1.5;
  return 1;
}

/** The first number in a rep prescription ("8-10" → 8, "AMRAP" → null). */
export function leadingReps(reps: string | null | undefined): number | null {
  const m = String(reps ?? "").match(/\d+/);
  return m ? Number(m[0]) : null;
}

function classifyReps(reps: number): Exclude<Intensity, "mixed"> {
  if (reps <= 5) return "strength";
  if (reps <= 12) return "hypertrophy";
  return "endurance";
}

/**
 * What this session is for.
 *
 * Volume-weighted rather than counted: three sets of five squats says more
 * about the day than one set of a warm-up band pull-apart, and counting
 * exercises would rate them the same.
 */
export function readSessionOutcome(session: {
  name?: string | null;
  exercises: SessionExercise[];
}): SessionOutcome {
  const byMuscle = new Map<string, { weight: number; direct: number }>();
  const byCategory = new Map<string, number>();
  const byEquipment = new Map<string, number>();
  const byIntensity = new Map<Intensity, number>();
  const patterns = new Set<string>();
  const trainedIds: string[] = [];
  const trainedNames: string[] = [];

  let total = 0;
  for (const ex of session.exercises) {
    if (ex.libraryExerciseId) trainedIds.push(ex.libraryExerciseId);
    trainedNames.push(ex.name.trim().toLowerCase());

    const weight = Math.max(1, ex.sets ?? 3) * roleWeight(ex.role);
    if (weight === 0) continue; // warm-up: recorded as trained, ignored for focus

    const pattern = movementPattern(ex.name);
    if (pattern) patterns.add(pattern);

    total += weight;
    const muscle = ex.library?.muscleGroup ?? null;
    if (muscle) {
      const entry = byMuscle.get(muscle) ?? { weight: 0, direct: 0 };
      entry.weight += weight;
      entry.direct += 1;
      byMuscle.set(muscle, entry);
    }
    const category = ex.library?.category ?? null;
    if (category) byCategory.set(category, (byCategory.get(category) ?? 0) + weight);
    const kit = ex.library?.equipment ?? null;
    if (kit) byEquipment.set(kit, (byEquipment.get(kit) ?? 0) + weight);

    const reps = leadingReps(ex.reps);
    if (reps !== null) {
      const band = classifyReps(reps);
      byIntensity.set(band, (byIntensity.get(band) ?? 0) + weight);
    }
  }

  const emphasis: MuscleEmphasis[] = [...byMuscle.entries()]
    .map(([muscleGroup, { weight, direct }]) => ({
      muscleGroup,
      share: total > 0 ? weight / total : 0,
      directExercises: direct,
    }))
    .sort((a, b) => b.share - a.share || a.muscleGroup.localeCompare(b.muscleGroup));

  const modality = topKey(byCategory) ?? "resistance";
  const equipment = [...byEquipment.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([kit]) => kit);

  // A session counts as one intensity only when most of its volume agrees.
  // Anything more mixed than that gets the honest answer, because prescribing
  // an extra at 5 reps off the back of one heavy single would be wrong.
  const intensityTotal = [...byIntensity.values()].reduce((a, b) => a + b, 0);
  const dominant = topKey(byIntensity);
  const intensity: Intensity =
    dominant && intensityTotal > 0 && (byIntensity.get(dominant) ?? 0) / intensityTotal >= 0.6
      ? dominant
      : "mixed";

  const outcome: Omit<SessionOutcome, "label"> = {
    emphasis,
    modality,
    intensity,
    equipment,
    patterns: [...patterns].sort(),
    trained: { libraryExerciseIds: trainedIds, names: trainedNames },
  };
  return { ...outcome, label: outcomeLabel(outcome) };
}

function topKey<K>(counts: Map<K, number>): K | null {
  let best: K | null = null;
  let bestVal = 0;
  for (const [k, v] of counts) if (v > bestVal) { best = k; bestVal = v; }
  return best;
}

const muscleLabel = (m: string) => titleCase(m).toLowerCase();

/**
 * The header line for the picker: what the athlete is adding *to*.
 *
 * Named by its two biggest muscle groups plus how it's loaded, which is how
 * people describe a session to each other ("heavy back and biceps"). A session
 * that isn't resistance work is named by its modality instead, because "quads ·
 * endurance" is a poor description of a rowing conditioning piece.
 */
export function outcomeLabel(outcome: Omit<SessionOutcome, "label">): string {
  if (outcome.emphasis.length === 0) return "Today's session";
  if (outcome.modality !== "resistance") return titleCase(outcome.modality);

  const top = outcome.emphasis.slice(0, 2).map((e) => muscleLabel(e.muscleGroup));
  const muscles = top.length === 2 ? `${top[0]} & ${top[1]}` : top[0];
  // Sentence case, not title case: "Quads & hamstrings", not "Quads & Hamstrings".
  const named = muscles.charAt(0).toUpperCase() + muscles.slice(1);
  return outcome.intensity === "mixed" ? named : `${named} · ${outcome.intensity}`;
}

/** Share of the session's volume a muscle group accounts for. */
function shareOf(outcome: SessionOutcome, muscle: string): number {
  return outcome.emphasis.find((e) => e.muscleGroup === muscle)?.share ?? 0;
}

function directCount(outcome: SessionOutcome, muscle: string): number {
  return outcome.emphasis.find((e) => e.muscleGroup === muscle)?.directExercises ?? 0;
}

/**
 * What to add an extra with.
 *
 * Sets and reps follow the day rather than the movement: adding a 15-rep set on
 * a heavy triple day trains something the session wasn't training. Rest is
 * shorter than a main lift's because this is accessory work at the end of a
 * session, and long rests are how a bonus exercise turns into another
 * half-hour.
 */
export function prescribeExtra(outcome: SessionOutcome, item: LibraryItem): Prescription {
  // A held movement is prescribed in time, whatever the day is doing. Offering
  // "3 × 12" of a plank is the thing timed exercises exist to stop.
  if (isTimedMovement(item.name)) {
    const seconds = item.category === "mobility" ? 30 : 40;
    return { sets: 3, reps: "1", restSeconds: 45, durationSeconds: seconds };
  }
  if (item.category === "mobility") return { sets: 2, reps: "10", restSeconds: 45 };
  if (FINISHER_CATEGORIES.has(item.category)) return { sets: 3, reps: "20", restSeconds: 60 };
  if (item.muscleGroup === "core") return { sets: 3, reps: "15", restSeconds: 45 };
  switch (outcome.intensity) {
    case "strength": return { sets: 3, reps: "8", restSeconds: 90 };
    case "endurance": return { sets: 3, reps: "15", restSeconds: 60 };
    case "hypertrophy": return { sets: 3, reps: "12", restSeconds: 75 };
    default: return { sets: 3, reps: "10", restSeconds: 75 };
  }
}

/**
 * Free-text "exercises to avoid" from the athlete's preferences, as matchable
 * terms. Split on commas and newlines because that is how people write a list
 * into a textarea.
 */
export function parseAvoidTerms(text: string | null | undefined): string[] {
  return String(text ?? "")
    .split(/[,\n;]+/)
    .map((t) => t.trim().toLowerCase())
    .filter((t) => t.length >= 3);
}

/** Crude singular, so "squats" in the avoid list matches "Back Barbell Squat". */
const stem = (w: string) => (w.length > 3 && w.endsWith("s") ? w.slice(0, -1) : w);

const wordsOf = (s: string) =>
  new Set(s.toLowerCase().replace(/[^\w\s-]/g, " ").split(/[\s-]+/).filter(Boolean).map(stem));

/** True when every significant word of an avoid term appears in the name. */
export function matchesAvoid(name: string, terms: string[]): boolean {
  if (terms.length === 0) return false;
  const nameWords = wordsOf(name);
  return terms.some((term) => {
    const termWords = [...wordsOf(term)].filter((w) => w.length >= 3);
    return termWords.length > 0 && termWords.every((w) => nameWords.has(w));
  });
}

export type SuggestOptions = {
  /** Muscle groups the athlete has asked to prioritise (UserPreferences). */
  focusMuscleGroups?: string[];
  /** Superseded by avoidIds — kept so any athlete's pre-picker free-text
   *  answer still applies until they re-pick it in the new UI. */
  avoid?: string | null;
  /** Closed-vocabulary pick list (UserPreferences.avoidedExerciseIds) —
   *  exact LibraryExercise ids, filtered the same way as equipment/variety
   *  below rather than matched by name. */
  avoidIds?: string[];
  limit?: number;
};

/** A scored candidate, before the list is thinned for variety. */
type Scored = {
  suggestion: ExtraSuggestion;
  score: number;
  /** Fewer words = the plainer variant, preferred on a tie. */
  plainness: number;
  taken: boolean;
};

/**
 * What each repeat of a muscle group already in the list costs.
 *
 * Ranked strictly, a push day returns six chest movements — every one a fine
 * answer, and no help at all in choosing between them. Spreading the list
 * round-robin across muscle groups fixes that and breaks something worse: it
 * floats a weak filler to the top of the list because it was the only one of
 * its kind. Charging a fixed price per repeat keeps the list honestly ordered
 * by how good each suggestion is, while still making room for a choice.
 */
const REPEAT_COST = 0.3;

/**
 * Extras worth offering for this session, best first.
 *
 * Relevance is the gate, not just the sort: a candidate that serves neither the
 * session's emphasis nor a muscle that backs it up is dropped. Core, mobility
 * and conditioning are the exceptions — they are always a legitimate way to
 * spend ten more minutes, so they stay in the list and rank below the work that
 * extends the outcome directly.
 */
export function suggestExtras(
  outcome: SessionOutcome,
  library: LibraryItem[],
  { focusMuscleGroups = [], avoid = null, avoidIds = [], limit = 8 }: SuggestOptions = {},
): ExtraSuggestion[] {
  const avoidTerms = parseAvoidTerms(avoid);
  const avoidedIdSet = new Set(avoidIds);
  const trainedIds = new Set(outcome.trained.libraryExerciseIds);
  const trainedNames = new Set(outcome.trained.names);
  const equipmentInUse = new Set(outcome.equipment);
  const focus = new Set(focusMuscleGroups);
  const topMuscle = outcome.emphasis[0]?.muscleGroup ?? null;

  const scored: Scored[] = [];

  for (const item of library) {
    if (trainedIds.has(item.id)) continue;
    if (trainedNames.has(item.name.trim().toLowerCase())) continue;
    if (matchesAvoid(item.name, avoidTerms)) continue;
    if (avoidedIdSet.has(item.id)) continue;
    // Never a sensible bonus exercise: a fresh CNS and a coach's eye are the
    // entry price for the Olympic lifts, and by definition neither is on offer
    // at the end of a session someone is extending on a whim.
    if (item.category === "olympic") continue;

    const muscle = item.muscleGroup;
    const direct = shareOf(outcome, muscle);
    // full_body work serves whatever the session is doing, at a discount.
    const wholeBody = muscle === "full_body" ? 0.4 : 0;
    const synergy = Math.max(
      0,
      ...(SYNERGISTS[muscle] ?? []).map((s) => shareOf(outcome, s) * 0.6),
    );
    const relevance = Math.max(direct, synergy, wholeBody);

    const isCore = muscle === "core";
    const isFinisher = FINISHER_CATEGORIES.has(item.category);
    const isMobility = item.category === "mobility";
    const alwaysAllowed = isCore || isFinisher || isMobility;
    if (relevance === 0 && !alwaysAllowed) continue; // unrelated to today

    // Diminishing returns — the heart of this. A muscle group the session has
    // already hammered gains less from one more exercise than a muscle that
    // belongs to the same outcome and hasn't been touched. Applied as a
    // multiplier rather than a flat bonus so it scales with how much the
    // session actually cares: it can lift the untrained synergist on a
    // chest-saturated push day without ever floating an unrelated muscle.
    const hits = directCount(outcome, muscle);
    let score = relevance * saturation(hits);

    // Modality. An extra should feel like the same workout; a finisher is
    // allowed to break that, a mobility piece is a cool-down and ranks last.
    if (item.category === outcome.modality) score += 0.1;
    else if (isMobility) score -= 0.3;
    else if (isFinisher) score -= 0.2;

    // Kit already in front of them beats walking across the gym.
    if (item.equipment && equipmentInUse.has(item.equipment)) score += 0.15;
    else if (item.equipment === "bodyweight") score += 0.05;

    // Don't re-run a pattern the session already did — that is more of the same
    // movement, not more training.
    const pattern = movementPattern(item.name);
    if (pattern && outcome.patterns.includes(pattern)) score -= 0.3;
    // Extras are accessory work, added onto existing fatigue.
    if (pattern && HEAVY_PATTERNS.has(pattern) && item.equipment === "barbell") score -= 0.25;

    if (focus.has(muscle)) score += 0.2;

    const kind: SuggestionKind = isMobility
      ? "mobility"
      : isFinisher || (isCore && direct === 0)
        ? "finisher"
        : hits === 0 && relevance > 0
          ? "fills-a-gap"
          : "more-volume";

    scored.push({
      suggestion: {
        exercise: item,
        kind,
        reason: reasonFor(kind, item, { topMuscle, equipmentInUse, focus, trainedDirectly: direct > 0 }),
        prescription: prescribeExtra(outcome, item),
        score: round3(score),
      },
      score,
      plainness: wordsOf(item.name).size,
      taken: false,
    });
  }

  // Best first, charging REPEAT_COST for every muscle group already on the list.
  scored.sort(
    (a, b) =>
      b.score - a.score ||
      a.plainness - b.plainness ||
      a.suggestion.exercise.name.localeCompare(b.suggestion.exercise.name),
  );

  const out: ExtraSuggestion[] = [];
  const shown = new Map<string, number>();
  while (out.length < limit) {
    let best: Scored | null = null;
    let bestValue = -Infinity;
    for (const candidate of scored) {
      if (candidate.taken) continue;
      const seen = shown.get(candidate.suggestion.exercise.muscleGroup) ?? 0;
      const value = candidate.score - seen * REPEAT_COST;
      if (value > bestValue) { bestValue = value; best = candidate; }
    }
    if (!best) break; // nothing left to offer
    best.taken = true;
    const muscle = best.suggestion.exercise.muscleGroup;
    const seen = shown.get(muscle) ?? 0;
    shown.set(muscle, seen + 1);
    // The second exercise for a muscle group can't repeat the first one's
    // reason — "nothing has hit triceps yet" twice in a row reads as a bug, and
    // the second time it isn't even true any more.
    out.push(
      seen === 0
        ? best.suggestion
        : { ...best.suggestion, reason: `Another way to add ${muscleLabel(muscle)} work today.` },
    );
  }
  return out;
}

const round3 = (n: number) => Math.round(n * 1000) / 1000;

/** How much value is left in a muscle group that already has `hits` exercises. */
function saturation(hits: number): number {
  if (hits <= 0) return 1;
  if (hits === 1) return 0.8;
  if (hits === 2) return 0.6;
  return 0.45;
}

/** Coach-voice copy for why an extra fits today. */
function reasonFor(
  kind: SuggestionKind,
  item: LibraryItem,
  ctx: {
    topMuscle: string | null;
    equipmentInUse: Set<string>;
    focus: Set<string>;
    /** Whether the session actually trained this muscle — the cool-down copy
     *  must not claim it did when it didn't. */
    trainedDirectly: boolean;
  },
): string {
  const muscle = muscleLabel(item.muscleGroup);
  const top = ctx.topMuscle ? muscleLabel(ctx.topMuscle) : "today's";

  const lead = (() => {
    switch (kind) {
      case "fills-a-gap":
        return `Backs up today's ${top} work — nothing has hit ${muscle} directly yet.`;
      case "finisher":
        return item.muscleGroup === "core"
          ? `Core to finish on, without adding to the ${top} load.`
          : `A conditioning finisher on top of today's ${top} work.`;
      case "mobility":
        return ctx.trainedDirectly
          ? `Mobility to cool down the ${muscle} you've just trained.`
          : `Mobility to finish on, once the work is done.`;
      default:
        return `More ${muscle} volume, which is what today is built around.`;
    }
  })();

  // One follow-on sentence at most — this is a row on a phone, mid-workout.
  // What the athlete asked for outranks a note about where the kit is.
  if (ctx.focus.has(item.muscleGroup)) return `${lead} One you've asked to prioritise.`;
  if (item.equipment && ctx.equipmentInUse.has(item.equipment)) {
    return `${lead} Same ${equipmentLabel(item.equipment).toLowerCase()} you're already on.`;
  }
  return lead;
}

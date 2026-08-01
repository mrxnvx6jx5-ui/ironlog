/**
 * Fuzzy-match exercise names from an imported sheet to the closed library
 * vocabulary (see PR #27 — every logged set must reference a real
 * LibraryExercise). Nothing here decides anything on its own: it ranks
 * candidates so the import preview can propose a mapping the athlete confirms.
 */

/** A library row, narrowed to what matching needs. */
export type LibraryEntry = { id: string; name: string };

export type MatchCandidate = {
  id: string;
  name: string;
  /** 0–1. 1 is an exact match after normalisation. */
  score: number;
};

export type NameMatch = {
  /** The name exactly as it appeared in the sheet. */
  sourceName: string;
  /** Best candidates, highest score first. May be empty. */
  candidates: MatchCandidate[];
};

/** At or above this, the preview pre-selects the match as confident. */
export const CONFIDENT_SCORE = 0.82;
/**
 * Below this a candidate is not worth offering at all.
 *
 * Deliberately permissive: nothing under CONFIDENT_SCORE is ever auto-applied,
 * so a weak suggestion only costs the athlete a glance, whereas no suggestion
 * costs them a scroll through the whole library. Variants like
 * "Squats, paused" land around 0.42 against "Back Squat" and are worth showing.
 */
export const SUGGESTION_FLOOR = 0.35;

/**
 * Gym shorthand and irregular plurals → the words the library actually uses.
 * Applied whole-token only, so "db" expands but "dumbbell" is untouched.
 *
 * Regular plurals are handled by `singularise` instead; only forms it would get
 * wrong belong here ("presses" → "presse", "raises" → "rais").
 *
 * Note "lat" is deliberately absent: expanding it to "lateral" would conflate
 * "Lat Pulldown" (latissimus) with "Lateral Raise", which are different lifts.
 */
const ABBREVIATIONS: Record<string, string> = {
  bb: "barbell",
  db: "dumbbell",
  dbs: "dumbbell",
  kb: "kettlebell",
  bw: "bodyweight",
  ohp: "overhead press",
  rdl: "romanian deadlift",
  sldl: "stiff leg deadlift",
  bor: "bent over row",
  ohs: "overhead squat",
  gm: "good morning",
  hs: "hack squat",
  pu: "pull up",
  cg: "close grip",
  wg: "wide grip",
  ez: "ez bar",
  smith: "smith machine",
  ext: "extension",
  // Irregular / ambiguous plurals.
  presses: "press",
  raises: "raise",
  flies: "fly",
  flys: "fly",
};

/**
 * Strip a regular plural. "ss" endings are left alone so "press" and "cross"
 * survive; the length guard only protects 1–2 character tokens, because real
 * plurals in this domain get as short as "ups" → "up".
 */
export function singularise(token: string): string {
  if (token.length <= 2) return token;
  if (token.endsWith("ss")) return token;
  return token.endsWith("s") ? token.slice(0, -1) : token;
}

/** Lowercase, expand shorthand, singularise, strip punctuation, collapse whitespace. */
export function normaliseExerciseName(raw: string): string {
  const tokens = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  return tokens
    // The explicit map wins; anything it doesn't cover falls through to the
    // general plural rule, so "Pull Ups" and "Pull Up" normalise alike.
    .map((t) => ABBREVIATIONS[t] ?? singularise(t))
    .join(" ")
    .trim();
}

/** Character bigrams of a string, used for the Dice coefficient. */
function bigrams(s: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < s.length - 1; i++) out.push(s.slice(i, i + 2));
  return out;
}

/** Sørensen–Dice similarity over character bigrams — tolerant of typos. */
export function diceCoefficient(a: string, b: string): number {
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return 0;

  const aGrams = bigrams(a);
  const bGrams = bigrams(b);
  // Multiset intersection: consume each b-gram at most once.
  const pool = new Map<string, number>();
  for (const g of bGrams) pool.set(g, (pool.get(g) ?? 0) + 1);

  let shared = 0;
  for (const g of aGrams) {
    const n = pool.get(g) ?? 0;
    if (n > 0) {
      shared++;
      pool.set(g, n - 1);
    }
  }
  return (2 * shared) / (aGrams.length + bGrams.length);
}

/**
 * Similarity of two already-normalised names, 0–1.
 *
 * Blends three signals because each alone misfires: Dice handles typos but
 * over-rewards shared prefixes, Jaccard handles word order but ignores partial
 * words, and containment is what actually catches "bb bench" ⊂ "barbell bench
 * press" — the dominant shape in hand-kept sheets.
 */
export function similarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;

  const aTokens = new Set(a.split(" "));
  const bTokens = new Set(b.split(" "));
  let intersection = 0;
  for (const t of aTokens) if (bTokens.has(t)) intersection++;

  const union = aTokens.size + bTokens.size - intersection;
  const jaccard = union === 0 ? 0 : intersection / union;
  const containment = intersection / Math.min(aTokens.size, bTokens.size);
  const dice = diceCoefficient(a, b);

  return 0.4 * dice + 0.25 * jaccard + 0.35 * containment;
}

/** Rank library entries against one source name, best first. */
export function matchExerciseName(
  sourceName: string,
  library: LibraryEntry[],
  limit = 5,
): MatchCandidate[] {
  const needle = normaliseExerciseName(sourceName);
  if (!needle) return [];

  return library
    .map((entry) => ({
      id: entry.id,
      name: entry.name,
      score: similarity(needle, normaliseExerciseName(entry.name)),
    }))
    .filter((c) => c.score >= SUGGESTION_FLOOR)
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
    .slice(0, limit);
}

/**
 * Match every distinct source name in one pass, preserving first-seen order so
 * the preview lists exercises in the order they appear in the sheet.
 */
export function matchAllNames(
  sourceNames: string[],
  library: LibraryEntry[],
  limit = 5,
): NameMatch[] {
  const seen = new Set<string>();
  const distinct: string[] = [];
  for (const name of sourceNames) {
    const key = name.trim().toLowerCase();
    if (key && !seen.has(key)) {
      seen.add(key);
      distinct.push(name.trim());
    }
  }
  return distinct.map((sourceName) => ({
    sourceName,
    candidates: matchExerciseName(sourceName, library, limit),
  }));
}

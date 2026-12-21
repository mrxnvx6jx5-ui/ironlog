/**
 * Deterministic matcher: our LibraryExercise catalogue -> free-exercise-db
 * dataset entries. See docs/exercise-overhaul.md Step 1 Part A — no LLM,
 * no randomness, same input always produces the same output.
 *
 * Read-only: makes no database writes. Reads LibraryExercise (SELECT only)
 * and the downloaded dataset file; writes only docs/exercise-matches.csv.
 *
 * Matching, in order:
 *   1. Exact — both names normalised (lowercase, punctuation stripped, a
 *      few gym abbreviations expanded, each word depluralised, words
 *      SORTED) compare equal. Sorting word order out at this stage means
 *      "Squat, Barbell" and "Barbell Squat" still count as exact — the
 *      dataset and our own catalogue don't agree on word order, and
 *      penalising that here would push a lot of real matches down into
 *      "fuzzy" for no good reason.
 *   2. Fuzzy — a similarity score (0-1) between the same normalised forms,
 *      WITHOUT sorting this time (so word order IS a signal here): a
 *      blend of token-set Jaccard (order-insensitive, catches reordering
 *      and missing/extra words) and a Levenshtein-distance ratio
 *      (order-sensitive, catches spelling/minor-wording differences).
 *      Every one of our exercises gets the best-scoring dataset entry
 *      reported, even below the "fuzzy" floor — status alone says whether
 *      to trust it, the score is there either way so a human reviewer
 *      doesn't have to go looking for what the closest candidate was.
 *
 * Usage:
 *   npx tsx scripts/match-exercises.ts
 *
 * Requires:
 *   - data/free-exercise-db/exercises.json (see that directory's README.md)
 *   - SUPABASE_SERVICE_ROLE_KEY / NEXT_PUBLIC_SUPABASE_URL in the environment
 */

import { readFileSync, writeFileSync } from "node:fs";
import { createAdminClient } from "@/lib/supabase/admin";

const DATASET_PATH = "data/free-exercise-db/exercises.json";
const OUT_PATH = "docs/exercise-matches.csv";

/** Below this, status is "none" — the best candidate is still reported,
 *  just flagged as not worth trusting without a human looking at it. */
const FUZZY_FLOOR = 0.5;

/** Gym-shorthand equivalences, normalised to one canonical word. Expanding
 *  BOTH sides the same way is what lets "DB Bench Press" and "Dumbbell
 *  Bench Press" compare equal — critically, a name with NO equipment word
 *  at all still normalises to no equipment word, so "Bench Press" stays
 *  distinct from both rather than being pulled in by a word that was never
 *  there. Scoped to the three the task named plus the one other one-to-one
 *  equivalence common enough in this catalogue to be worth it (kb);
 *  anything rarer is left to the fuzzy score rather than grown into an
 *  open-ended slang dictionary. */
const ABBREVIATIONS: Record<string, string> = {
  db: "dumbbell",
  bb: "barbell",
  kb: "kettlebell",
};

type DatasetExercise = { id: string; name: string; instructions: string[] };
type LibraryRow = { id: string; name: string };
type MatchRow = { our_id: string; our_name: string; match_id: string; match_name: string; score: string; status: "exact" | "fuzzy" | "none" };

/** Naive English depluraliser — good enough for exercise-name nouns, not
 *  meant to be linguistically complete. Left alone under 4 letters so
 *  short words ("abs", "lat") don't get mangled into nonsense. */
function depluralizeWord(word: string): string {
  if (word.length <= 3) return word;
  if (word.endsWith("ies")) return word.slice(0, -3) + "y";
  if (/(ch|sh|x|ss)es$/.test(word)) return word.slice(0, -2);
  if (word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1);
  return word;
}

/** Lowercase, punctuation stripped, abbreviations expanded, each word
 *  depluralised — word ORDER preserved. The shared first pass both the
 *  ordered and sorted forms below build on. */
function normalizeWords(name: string): string[] {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean)
    .map((w) => depluralizeWord(ABBREVIATIONS[w] ?? w));
}

/** For the fuzzy score — order is a real signal here. */
function normalizedOrdered(name: string): string {
  return normalizeWords(name).join(" ");
}

/** For the exact-match test only — order is NOT a signal there. */
function normalizedSorted(name: string): string {
  return [...normalizeWords(name)].sort().join(" ");
}

function levenshtein(a: string, b: string): number {
  const dp: number[][] = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = 0; i <= a.length; i++) dp[i][0] = i;
  for (let j = 0; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = a[i - 1] === b[j - 1]
        ? dp[i - 1][j - 1]
        : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
    }
  }
  return dp[a.length][b.length];
}

/** 0-1 similarity between two ALREADY-ordered-normalised strings. */
function similarity(aOrdered: string, bOrdered: string): number {
  if (aOrdered === bOrdered) return 1;
  const aTok = aOrdered.split(" ").filter(Boolean);
  const bTok = bOrdered.split(" ").filter(Boolean);
  const aSet = new Set(aTok);
  const bSet = new Set(bTok);
  const intersection = [...aSet].filter((t) => bSet.has(t)).length;
  const union = new Set([...aTok, ...bTok]).size;
  const jaccard = union === 0 ? 0 : intersection / union;
  const dist = levenshtein(aOrdered, bOrdered);
  const maxLen = Math.max(aOrdered.length, bOrdered.length) || 1;
  const levRatio = 1 - dist / maxLen;
  // Jaccard weighted higher: word-order and minor extra/missing words are
  // the dominant difference between this catalogue and the dataset's
  // naming, not character-level typos.
  return 0.7 * jaccard + 0.3 * levRatio;
}

function csvField(value: unknown): string {
  if (value === null || value === undefined) return "";
  const s = String(value);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

async function fetchLibraryExercises(): Promise<LibraryRow[]> {
  const db = createAdminClient();
  const pageSize = 1000;
  const rows: LibraryRow[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await db
      .from("LibraryExercise")
      .select("id, name")
      .order("id", { ascending: true })
      .range(from, from + pageSize - 1);
    if (error) throw new Error(`LibraryExercise: ${error.message}`);
    const page = (data ?? []) as LibraryRow[];
    rows.push(...page);
    if (page.length < pageSize) break;
  }
  return rows;
}

async function main() {
  const dataset = JSON.parse(readFileSync(DATASET_PATH, "utf8")) as DatasetExercise[];
  const ours = await fetchLibraryExercises();

  const datasetNormalized = dataset.map((d) => ({
    entry: d,
    sorted: normalizedSorted(d.name),
    ordered: normalizedOrdered(d.name),
  }));

  // Exact-match lookup: normalisedSorted -> dataset entries sharing it.
  // Ties broken by dataset id, ascending — deterministic, never random.
  const exactByKey = new Map<string, typeof datasetNormalized>();
  for (const d of datasetNormalized) {
    const list = exactByKey.get(d.sorted) ?? [];
    list.push(d);
    exactByKey.set(d.sorted, list);
  }
  for (const list of exactByKey.values()) list.sort((a, b) => a.entry.id.localeCompare(b.entry.id));

  const results: MatchRow[] = [];
  const counts = { exact: 0, fuzzy: 0, none: 0 };

  for (const our of ours) {
    const ourSorted = normalizedSorted(our.name);
    const ourOrdered = normalizedOrdered(our.name);

    const exact = exactByKey.get(ourSorted);
    if (exact && exact.length > 0) {
      const best = exact[0];
      results.push({
        our_id: our.id, our_name: our.name,
        match_id: best.entry.id, match_name: best.entry.name,
        score: "1", status: "exact",
      });
      counts.exact++;
      continue;
    }

    let bestScore = -1;
    let bestEntry: DatasetExercise | null = null;
    for (const d of datasetNormalized) {
      const score = similarity(ourOrdered, d.ordered);
      if (score > bestScore) { bestScore = score; bestEntry = d.entry; }
    }

    const status = bestScore >= FUZZY_FLOOR ? "fuzzy" : "none";
    results.push({
      our_id: our.id, our_name: our.name,
      match_id: bestEntry?.id ?? "", match_name: bestEntry?.name ?? "",
      score: bestScore >= 0 ? bestScore.toFixed(3) : "",
      status,
    });
    counts[status]++;
  }

  const header = ["our_id", "our_name", "match_id", "match_name", "score", "status"];
  const lines = [header.join(",")];
  for (const r of results) {
    lines.push(header.map((h) => csvField(r[h as keyof MatchRow])).join(","));
  }
  writeFileSync(OUT_PATH, lines.join("\n") + "\n");

  console.log(`Wrote ${results.length} rows to ${OUT_PATH}`);
  console.log(`  exact: ${counts.exact}`);
  console.log(`  fuzzy: ${counts.fuzzy}`);
  console.log(`  none:  ${counts.none}`);
}

main().catch((e) => {
  console.error("[match-exercises] failed:", e);
  process.exit(1);
});

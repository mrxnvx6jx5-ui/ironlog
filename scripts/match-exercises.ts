/**
 * Deterministic matcher: our history-bearing LibraryExercise rows ->
 * free-exercise-db dataset entries. See docs/exercise-overhaul.md Step 1
 * Part A — no LLM, no randomness, same input always produces the same
 * output.
 *
 * Read-only: makes no database writes. Reads LibraryExercise/Exercise/
 * SetLog (SELECT only) and the downloaded dataset file; writes only
 * docs/exercise-matches.csv and docs/exercise-match-report.txt.
 *
 * Scope: ONLY LibraryExercise rows with history_count > 0 are matched —
 * per "The approach", an exercise with no history is archived in Part C
 * regardless of whether the dataset has something that looks like it, so
 * matching it here would be wasted work. history_count is computed the
 * same way as scripts/export-exercises.ts: direct Exercise rows pointing at
 * it, plus SetLog rows under those Exercise rows (transitive). "Excluding
 * custom exercises" per the prompt: Step 0 established there is no
 * custom-exercise feature in this codebase at all, so there's nothing to
 * exclude — every row here is built-in.
 *
 * Matching, in order:
 *   1. Exact — both names normalised (lowercase, punctuation stripped, gym
 *      abbreviations expanded — db/bb/kb/ez — each word depluralised, words
 *      SORTED) compare equal. Sorting word order out at this stage means
 *      "Squat, Barbell" and "Barbell Squat" still count as exact — the
 *      dataset and our own catalogue don't agree on word order, and
 *      penalising that here would push a lot of real matches down into
 *      "fuzzy" for no good reason.
 *   2. Fuzzy — a combined score (0-1): 80% a name similarity (WITHOUT
 *      sorting this time, so word order IS a signal — a blend of
 *      token-set Jaccard and a Levenshtein-distance ratio) and 20% an
 *      equipment-agreement bonus (1 when both sides normalise to the same
 *      equipment, 0.5 when either side doesn't say, 0 when they actively
 *      disagree). Every one of our exercises gets its top 3 dataset
 *      candidates reported, regardless of score — status alone says
 *      whether to trust the best one, the other two are there so a human
 *      reviewer doesn't have to go looking for what else was close.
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
const MATCHES_PATH = "docs/exercise-matches.csv";
const REPORT_PATH = "docs/exercise-match-report.txt";

/** Below this, status is "none" — the top candidate is still reported in
 *  the CSV, just flagged as not worth trusting without a human looking. */
const FUZZY_FLOOR = 0.5;

/** Gym-shorthand equivalences, normalised to one canonical word. Expanding
 *  BOTH sides the same way is what lets "DB Bench Press" and "Dumbbell
 *  Bench Press" compare equal — critically, a name with NO equipment word
 *  at all still normalises to no equipment word, so "Bench Press" stays
 *  distinct from both rather than being pulled in by a word that was never
 *  there. "ez"/"ez-bar" is handled separately below (a two-word phrase, not
 *  a single token) before this map runs. */
const ABBREVIATIONS: Record<string, string> = {
  db: "dumbbell",
  bb: "barbell",
  kb: "kettlebell",
};

/** free-exercise-db's equipment vocabulary, normalised to ours (LibraryExercise.
 *  equipment: barbell | dumbbell | machine | cable | bodyweight | kettlebell |
 *  bands) for comparison purposes only — never written anywhere. Anything not
 *  listed (medicine ball, exercise ball, foam roll, other, null) is left as a
 *  distinct "unmapped" bucket rather than forced into one of ours. */
const EQUIPMENT_MAP: Record<string, string> = {
  "body only": "bodyweight",
  barbell: "barbell",
  dumbbell: "dumbbell",
  cable: "cable",
  machine: "machine",
  kettlebells: "kettlebell",
  bands: "bands",
  "e-z curl bar": "barbell", // closest of our 7 categories; a scoring signal only
};

type DatasetExercise = {
  id: string;
  name: string;
  equipment: string | null;
  instructions: string[];
};
type LibraryRow = { id: string; name: string; equipment: string | null };
type Candidate = { entry: DatasetExercise; score: number };

type MatchRow = {
  our_id: string;
  our_name: string;
  history_count: number;
  github_id: string;
  github_name: string;
  score: string;
  status: "exact" | "fuzzy" | "none";
  proposed_action: string;
};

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

/** Lowercase, collapse the "ez (bar)?" phrase to one token, punctuation
 *  stripped, abbreviations expanded, each word depluralised — word ORDER
 *  preserved. The shared first pass both the ordered and sorted forms
 *  below build on. */
function normalizeWords(name: string): string[] {
  return name
    .toLowerCase()
    .replace(/\bez[\s-]*bar\b/g, "ezbar")
    .replace(/\bez\b/g, "ezbar")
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

function normalizeEquipment(raw: string | null | undefined): string | null {
  if (!raw) return null;
  return EQUIPMENT_MAP[raw.toLowerCase()] ?? raw.toLowerCase();
}

/** 1 when both sides agree, 0.5 when either side doesn't say, 0 when they
 *  actively disagree. Deliberately not binary — a library row with no
 *  equipment set (many of ours) shouldn't be penalised as hard as an actual
 *  mismatch (barbell vs dumbbell). */
function equipmentBonus(a: string | null, b: string | null): number {
  if (a == null || b == null) return 0.5;
  return a === b ? 1 : 0;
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

/** 0-1 name similarity between two ALREADY-ordered-normalised strings. */
function nameSimilarity(aOrdered: string, bOrdered: string): number {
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

async function fetchAll<T>(db: ReturnType<typeof createAdminClient>, table: string, columns: string): Promise<T[]> {
  const pageSize = 1000;
  const rows: T[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await db
      .from(table)
      .select(columns)
      .order("id", { ascending: true })
      .range(from, from + pageSize - 1);
    if (error) throw new Error(`${table}: ${error.message}`);
    const page = (data ?? []) as unknown as T[];
    rows.push(...page);
    if (page.length < pageSize) break;
  }
  return rows;
}

function tally(rows: Array<Record<string, unknown>>, key: string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const r of rows) {
    const v = r[key];
    if (v == null) continue;
    const k = String(v);
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return counts;
}

async function main() {
  const db = createAdminClient();

  const dataset = JSON.parse(readFileSync(DATASET_PATH, "utf8")) as DatasetExercise[];
  const allLibrary = await fetchAll<LibraryRow>(db, "LibraryExercise", "id, name, equipment");
  const exercises = await fetchAll<{ id: string; libraryExerciseId: string | null }>(
    db,
    "Exercise",
    "id, libraryExerciseId",
  );
  const setLogs = await fetchAll<{ id: string; exerciseId: string }>(db, "SetLog", "id, exerciseId");

  // history_count per LibraryExercise.id — same definition as export-exercises.ts.
  const directCount = tally(exercises as unknown as Record<string, unknown>[], "libraryExerciseId");
  const setLogCountByExerciseId = tally(setLogs as unknown as Record<string, unknown>[], "exerciseId");
  const exercisesByLibraryId = new Map<string, string[]>();
  for (const e of exercises) {
    if (e.libraryExerciseId == null) continue;
    const list = exercisesByLibraryId.get(e.libraryExerciseId) ?? [];
    list.push(e.id);
    exercisesByLibraryId.set(e.libraryExerciseId, list);
  }
  function historyCount(libraryId: string): number {
    const direct = directCount.get(libraryId) ?? 0;
    const transitive = (exercisesByLibraryId.get(libraryId) ?? []).reduce(
      (sum, exId) => sum + (setLogCountByExerciseId.get(exId) ?? 0),
      0,
    );
    return direct + transitive;
  }

  const ours = allLibrary
    .map((le) => ({ ...le, history_count: historyCount(le.id) }))
    .filter((le) => le.history_count > 0)
    .sort((a, b) => a.id.localeCompare(b.id)); // deterministic order

  const datasetNormalized = dataset.map((d) => ({
    entry: d,
    sorted: normalizedSorted(d.name),
    ordered: normalizedOrdered(d.name),
    equipment: normalizeEquipment(d.equipment),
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

  type Matched = {
    our: (typeof ours)[number];
    status: "exact" | "fuzzy" | "none";
    best: DatasetExercise | null;
    score: number;
    top3: Candidate[];
  };
  const matched: Matched[] = [];

  for (const our of ours) {
    const ourSorted = normalizedSorted(our.name);
    const ourOrdered = normalizedOrdered(our.name);
    const ourEquipment = normalizeEquipment(our.equipment);

    const candidates: Candidate[] = datasetNormalized
      .map((d) => ({
        entry: d.entry,
        score: 0.8 * nameSimilarity(ourOrdered, d.ordered) + 0.2 * equipmentBonus(ourEquipment, d.equipment),
      }))
      .sort((a, b) => b.score - a.score || a.entry.id.localeCompare(b.entry.id));
    const top3 = candidates.slice(0, 3);

    const exact = exactByKey.get(ourSorted);
    if (exact && exact.length > 0) {
      matched.push({ our, status: "exact", best: exact[0].entry, score: 1, top3 });
      continue;
    }

    const best = top3[0] ?? null;
    const status = best && best.score >= FUZZY_FLOOR ? "fuzzy" : "none";
    matched.push({ our, status, best: best?.entry ?? null, score: best?.score ?? 0, top3 });
  }

  // ---- proposed_action: group acceptable matches (exact/fuzzy) by github_id,
  // survivor = highest history_count, tie-broken by our_id ascending. ----
  const groupsByGithubId = new Map<string, Matched[]>();
  for (const m of matched) {
    if (m.status === "none" || !m.best) continue;
    const list = groupsByGithubId.get(m.best.id) ?? [];
    list.push(m);
    groupsByGithubId.set(m.best.id, list);
  }

  const proposedActionByOurId = new Map<string, string>();
  const sharedGithubIds: Array<{ githubId: string; githubName: string; ourIds: string[]; survivor: string }> = [];
  for (const [githubId, group] of groupsByGithubId) {
    const sorted = [...group].sort(
      (a, b) => b.our.history_count - a.our.history_count || a.our.id.localeCompare(b.our.id),
    );
    const survivor = sorted[0];
    proposedActionByOurId.set(survivor.our.id, `become:${githubId}`);
    for (const loser of sorted.slice(1)) {
      proposedActionByOurId.set(loser.our.id, `merge_into:${survivor.our.id}`);
    }
    if (group.length > 1) {
      sharedGithubIds.push({
        githubId,
        githubName: survivor.best!.name,
        ourIds: sorted.map((m) => m.our.id),
        survivor: survivor.our.id,
      });
    }
  }
  for (const m of matched) {
    if (m.status === "none") proposedActionByOurId.set(m.our.id, "keep_legacy");
  }

  // ---- Write docs/exercise-matches.csv ----
  const rows: MatchRow[] = matched.map((m) => ({
    our_id: m.our.id,
    our_name: m.our.name,
    history_count: m.our.history_count,
    github_id: m.best?.id ?? "",
    github_name: m.best?.name ?? "",
    score: m.score.toFixed(3),
    status: m.status,
    proposed_action: proposedActionByOurId.get(m.our.id) ?? "keep_legacy",
  }));
  const header = ["our_id", "our_name", "history_count", "github_id", "github_name", "score", "status", "proposed_action"];
  const csvLines = [header.join(",")];
  for (const r of rows) csvLines.push(header.map((h) => csvField(r[h as keyof MatchRow])).join(","));
  writeFileSync(MATCHES_PATH, csvLines.join("\n") + "\n");

  // ---- Report (docs/exercise-match-report.txt) — stop point A content ----
  const report: string[] = [];
  const p = (s = "") => report.push(s);

  const statusCounts = { exact: 0, fuzzy: 0, none: 0 };
  const actionCounts = new Map<string, number>();
  for (const r of rows) {
    statusCounts[r.status]++;
    const actionKind = r.proposed_action.split(":")[0];
    actionCounts.set(actionKind, (actionCounts.get(actionKind) ?? 0) + 1);
  }

  p("Exercise-overhaul Step 1 Part A — match report");
  p(`Matched ${ours.length} of ${allLibrary.length} LibraryExercise rows (history_count > 0) against ${dataset.length} dataset entries.`);
  p("=".repeat(78));
  p("");
  p("COUNTS BY STATUS");
  p(`  exact : ${statusCounts.exact}`);
  p(`  fuzzy : ${statusCounts.fuzzy}`);
  p(`  none  : ${statusCounts.none}`);
  p("");
  p("COUNTS BY PROPOSED ACTION");
  for (const [kind, count] of [...actionCounts.entries()].sort()) p(`  ${kind.padEnd(12)}: ${count}`);

  p("");
  p("ALL FUZZY ROWS");
  p("-".repeat(78));
  for (const m of matched.filter((m) => m.status === "fuzzy")) {
    p(`  [${m.our.id}] "${m.our.name}" (history=${m.our.history_count}) -> [${m.best!.id}] "${m.best!.name}" score=${m.score.toFixed(3)} action=${proposedActionByOurId.get(m.our.id)}`);
  }

  p("");
  p("ALL keep_legacy ROWS WITH TOP 3 CANDIDATES");
  p("-".repeat(78));
  for (const m of matched.filter((m) => m.status === "none")) {
    p(`  [${m.our.id}] "${m.our.name}" (history=${m.our.history_count})`);
    for (const c of m.top3) p(`      candidate: [${c.entry.id}] "${c.entry.name}" score=${c.score.toFixed(3)}`);
  }

  p("");
  p("ALL MERGES (github_id matched by more than one of our exercises)");
  p("-".repeat(78));
  for (const g of sharedGithubIds.sort((a, b) => a.githubId.localeCompare(b.githubId))) {
    p(`  github [${g.githubId}] "${g.githubName}" <- our ids: ${g.ourIds.join(", ")} (survivor: ${g.survivor})`);
  }
  if (sharedGithubIds.length === 0) p("  None — every github_id matched at most one of our exercises.");

  writeFileSync(REPORT_PATH, report.join("\n") + "\n");
  console.log(report.join("\n"));
  console.log("");
  console.log(`Wrote ${rows.length} rows to ${MATCHES_PATH}`);
  console.log(`Wrote report to ${REPORT_PATH}`);
}

main().catch((e) => {
  console.error("[match-exercises] failed:", e);
  process.exit(1);
});

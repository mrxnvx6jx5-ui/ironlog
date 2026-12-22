/**
 * Exercise overhaul Step 4 Part A (docs/exercise-overhaul.md): proposes an
 * art slug (from public/exercise-art/, Workout Guide first, Everkinetic
 * fallback — see Step 3) for every active LibraryExercise row (isArchived =
 * false). Makes NO database writes — this only writes docs/animation-map.csv.
 *
 * Matching reuses scripts/match-exercises.ts's normalisation (lowercase,
 * punctuation stripped, db/bb/kb/ez expanded, words depluralised) and
 * scoring (0.7 Jaccard + 0.3 Levenshtein-ratio name similarity, 0.2-weighted
 * equipment-agreement bonus) — same reasoning: our names and the art
 * sources' slugs disagree on word order and equipment phrasing far more
 * than they disagree letter-by-letter.
 *
 * Per exercise, in order:
 *   1. exact match (normalised, word-order-insensitive) against Workout
 *      Guide slugs
 *   2. fuzzy match (best score above FUZZY_FLOOR) against Workout Guide
 *   3. exact match against Everkinetic slugs
 *   4. fuzzy match against Everkinetic
 *   5. anything still unmatched goes to claude-haiku-4-5 in ONE batch — the
 *      full slug catalogue (both sources) is given ONCE as shared context,
 *      and the model picks a slug from it or says "none"; it is never asked
 *      to invent one, and the result is rejected if it names a slug not in
 *      that catalogue (see the post-LLM validation in main()).
 *
 * "shared" (many-to-one): computed after every exercise has a slug — any
 * (art_source, art_slug) pair claimed by more than one exercise is shared
 * by construction, not special-cased in the matching itself. Equipment
 * variants of the same movement (barbell/dumbbell bench press) naturally
 * fuzzy-match the same slug when no equipment-specific slug exists.
 *
 * Usage:
 *   npx tsx --env-file=.env.local scripts/map-animations.ts              # full run, calls the LLM for the ambiguous remainder
 *   npx tsx --env-file=.env.local scripts/map-animations.ts --no-llm     # rule pass only, unmatched rows stay art_source=none — for iterating without spending tokens
 */

import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";

const ART_DIR = "public/exercise-art";
const OUTPUT_PATH = "docs/animation-map.csv";
const LLM_CACHE_PATH = "data/animation-map-llm-cache.json";
const MODEL = "claude-haiku-4-5";
const FUZZY_FLOOR = 0.65;
const NO_LLM = process.argv.includes("--no-llm");

type ArtSource = "workout-guide" | "everkinetic" | "none";
type Method = "exact" | "fuzzy" | "llm" | "none";

type LibraryRow = { id: string; name: string; equipment: string | null };
type Slug = { source: Exclude<ArtSource, "none">; slug: string; normalizedSorted: string; normalizedOrdered: string };

type MappedRow = {
  id: string;
  name: string;
  equipment: string | null;
  artSource: ArtSource;
  artSlug: string | null;
  method: Method;
  score: number;
};

// ---- normalisation / scoring, mirrored from scripts/match-exercises.ts ---

const ABBREVIATIONS: Record<string, string> = { db: "dumbbell", bb: "barbell", kb: "kettlebell" };

function depluralizeWord(word: string): string {
  if (word.length <= 3) return word;
  if (word.endsWith("ies")) return word.slice(0, -3) + "y";
  if (/(ch|sh|x|ss)es$/.test(word)) return word.slice(0, -2);
  if (word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1);
  return word;
}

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

function normalizedOrdered(name: string): string {
  return normalizeWords(name).join(" ");
}
function normalizedSorted(name: string): string {
  return [...normalizeWords(name)].sort().join(" ");
}

function levenshtein(a: string, b: string): number {
  const dp: number[][] = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = 0; i <= a.length; i++) dp[i][0] = i;
  for (let j = 0; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = a[i - 1] === b[j - 1] ? dp[i - 1][j - 1] : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
    }
  }
  return dp[a.length][b.length];
}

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
  return 0.7 * jaccard + 0.3 * levRatio;
}

/** Slugs carry equipment as plain words ("dumbbell-bench-press"), so the
 *  bonus is just "does the exercise's equipment word appear among the
 *  slug's own normalised words" — 1 if so, 0.5 if our side has no equipment
 *  set, 0 if our equipment word is absent from a slug that clearly names a
 *  DIFFERENT one (rare; most slugs are equipment-agnostic). */
function equipmentBonus(equipment: string | null, slugWords: string[]): number {
  if (!equipment) return 0.5;
  const slugSet = new Set(slugWords);
  if (slugSet.has(equipment)) return 1;
  const OTHER_EQUIPMENT = ["barbell", "dumbbell", "cable", "machine", "kettlebell", "bands"];
  const namesOtherEquipment = OTHER_EQUIPMENT.some((e) => e !== equipment && slugSet.has(e));
  return namesOtherEquipment ? 0 : 0.5;
}

function csvField(value: unknown): string {
  if (value === null || value === undefined) return "";
  const s = String(value);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// ---- slug catalogue ---------------------------------------------------

function loadSlugs(): Slug[] {
  const entries = readdirSync(ART_DIR, { withFileTypes: true }).filter((d) => d.isDirectory());
  return entries.map((d) => {
    const isEverkinetic = d.name.startsWith("everkinetic-");
    const bareSlug = isEverkinetic ? d.name.slice("everkinetic-".length) : d.name;
    const words = bareSlug.replace(/-/g, " ");
    return {
      source: isEverkinetic ? "everkinetic" : "workout-guide",
      slug: d.name,
      normalizedSorted: normalizedSorted(words),
      normalizedOrdered: normalizedOrdered(words),
    };
  });
}

function bestMatch(ourName: string, equipment: string | null, slugs: Slug[]): { slug: Slug; score: number; exact: boolean } | null {
  const oursSorted = normalizedSorted(ourName);
  const oursOrdered = normalizedOrdered(ourName);

  const exact = slugs.find((s) => s.normalizedSorted === oursSorted);
  if (exact) return { slug: exact, score: 1, exact: true };

  let best: Slug | null = null;
  let bestScore = -1;
  for (const s of slugs) {
    const sim = nameSimilarity(oursOrdered, s.normalizedOrdered);
    const bonus = equipmentBonus(equipment, s.normalizedOrdered.split(" "));
    const score = 0.8 * sim + 0.2 * bonus;
    if (score > bestScore) { bestScore = score; best = s; }
  }
  if (best && bestScore >= FUZZY_FLOOR) return { slug: best, score: bestScore, exact: false };
  return null;
}

// ---- LLM pass for the ambiguous remainder --------------------------------

const AnimationPickSchema = z.object({
  id: z.string(),
  artSource: z.enum(["workout-guide", "everkinetic", "none"]),
  artSlug: z.string().nullable(),
});
const AnimationPickBatchSchema = z.object({ results: z.array(AnimationPickSchema) });

function buildSystemPrompt(slugs: Slug[]): string {
  const wg = slugs.filter((s) => s.source === "workout-guide").map((s) => s.slug).sort();
  const ek = slugs.filter((s) => s.source === "everkinetic").map((s) => s.slug).sort();
  return `You match strength-training exercise names to an illustration slug for an Australian training app.

You will get a JSON array of exercises, each with an id, name and equipment. For each, pick the single best-matching slug from the two lists below — or "none" if nothing reasonably depicts the same movement. NEVER invent a slug: your answer must be copied exactly from one of these two lists, or be "none".

Workout Guide slugs (prefer these — set artSource "workout-guide"):
${JSON.stringify(wg)}

Everkinetic slugs (fallback only — set artSource "everkinetic"):
${JSON.stringify(ek)}

When artSource is "none", artSlug must be null. Return exactly one result per id given, using the id unchanged.`;
}

function loadLlmCache(): Record<string, { artSource: ArtSource; artSlug: string | null }> {
  if (!existsSync(LLM_CACHE_PATH)) return {};
  return JSON.parse(readFileSync(LLM_CACHE_PATH, "utf8"));
}
function saveLlmCache(cache: Record<string, { artSource: ArtSource; artSlug: string | null }>) {
  writeFileSync(LLM_CACHE_PATH, JSON.stringify(cache, null, 2) + "\n");
}

async function classifyAmbiguousWithLlm(
  rows: LibraryRow[],
  slugs: Slug[],
): Promise<Map<string, { artSource: ArtSource; artSlug: string | null }>> {
  const cache = loadLlmCache();
  const result = new Map<string, { artSource: ArtSource; artSlug: string | null }>();
  const pending = rows.filter((r) => {
    if (cache[r.id]) { result.set(r.id, cache[r.id]); return false; }
    return true;
  });
  if (pending.length === 0) return result;

  if (!process.env.ANTHROPIC_API_KEY) {
    console.error(`[map-animations] ANTHROPIC_API_KEY is not set — ${pending.length} ambiguous rows have no cached answer.`);
    console.error("Stopping — set it in .env.local (never commit it) and re-run. No API calls were made.");
    process.exit(1);
  }

  const client = new Anthropic();
  const bySlugKey = new Map(slugs.map((s) => [`${s.source}:${s.slug}`, s]));
  const system = buildSystemPrompt(slugs);

  // A single batch here can be 600+ exercises (unlike Step 2's 20-at-a-time
  // rewrite batches). Rather than retry the WHOLE batch over a handful of
  // bad rows (missing ids, or a slug not in the catalogue), only the
  // failing subset is resent — up to MAX_ROUNDS times — so one big request
  // isn't all-or-nothing against a single flaky response.
  const MAX_ROUNDS = 3;
  let remaining = pending;

  for (let round = 1; round <= MAX_ROUNDS && remaining.length > 0; round++) {
    console.log(`  LLM round ${round}: ${remaining.length} exercise(s)...`);
    const payload = remaining.map((r) => ({ id: r.id, name: r.name, equipment: r.equipment }));

    // Streaming, not .parse() — 600+ results can push generation past the
    // 10-minute non-streaming ceiling (hit this for real: the SDK refuses a
    // large-max_tokens non-streaming call outright rather than silently
    // scaling its timeout). .stream().finalMessage() still gives
    // `parsed_output` the same way .parse() does.
    const stream = client.messages.stream({
      model: MODEL,
      max_tokens: 48000,
      system,
      messages: [{ role: "user", content: JSON.stringify(payload) }],
      output_config: { format: zodOutputFormat(AnimationPickBatchSchema) },
    });
    const response = await stream.finalMessage();

    const byId = response.parsed_output ? new Map(response.parsed_output.results.map((r) => [r.id, r])) : new Map();
    const stillFailing: LibraryRow[] = [];

    for (const r of remaining) {
      const pick = byId.get(r.id);
      if (!pick) { stillFailing.push(r); continue; }
      if (pick.artSource !== "none" && !bySlugKey.has(`${pick.artSource}:${pick.artSlug}`)) {
        console.error(`  round ${round}: invented slug for ${r.id} (${r.name}): ${pick.artSource}:${pick.artSlug}`);
        stillFailing.push(r);
        continue;
      }
      const value = { artSource: pick.artSource, artSlug: pick.artSource === "none" ? null : pick.artSlug };
      cache[r.id] = value;
      result.set(r.id, value);
    }
    saveLlmCache(cache); // persist after every round — a later round failing entirely must not lose this one's progress
    remaining = stillFailing;
  }

  // A row that keeps inventing a slug across every round (seen for real:
  // "Overhead Squat" repeated the same non-existent "overhead-squat" guess
  // 3/3 times) falls back to art_source=none rather than failing the whole
  // 600+-exercise batch over one stubborn row — it's exactly the kind of
  // thing the CSV review step exists to catch and fix by hand.
  if (remaining.length > 0) {
    console.error(`${remaining.length} row(s) never produced a valid slug after ${MAX_ROUNDS} rounds — falling back to art_source=none:`);
    for (const r of remaining) {
      console.error(`  ${r.id} (${r.name})`);
      const value = { artSource: "none" as const, artSlug: null };
      cache[r.id] = value;
      result.set(r.id, value);
    }
    saveLlmCache(cache);
  }

  return result;
}

// ---- main -----------------------------------------------------------------

async function fetchAll<T>(db: ReturnType<typeof createAdminClient>, table: string, columns: string): Promise<T[]> {
  const pageSize = 1000;
  const rows: T[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await db.from(table).select(columns).order("id", { ascending: true }).range(from, from + pageSize - 1);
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
    counts.set(String(v), (counts.get(String(v)) ?? 0) + 1);
  }
  return counts;
}

async function main() {
  const db = createAdminClient();
  const slugs = loadSlugs();
  const slugsOnDisk = new Set(slugs.map((s) => s.slug));

  const { data, error } = await db
    .from("LibraryExercise")
    .select("id, name, equipment")
    .eq("isArchived", false)
    .order("name", { ascending: true });
  if (error) throw new Error(`LibraryExercise: ${error.message}`);
  const rows = (data ?? []) as LibraryRow[];

  const workoutGuideSlugs = slugs.filter((s) => s.source === "workout-guide");
  const everkineticSlugs = slugs.filter((s) => s.source === "everkinetic");

  const ruled: MappedRow[] = [];
  const ambiguous: LibraryRow[] = [];

  for (const row of rows) {
    const wgMatch = bestMatch(row.name, row.equipment, workoutGuideSlugs);
    if (wgMatch) {
      ruled.push({ id: row.id, name: row.name, equipment: row.equipment, artSource: "workout-guide", artSlug: wgMatch.slug.slug, method: wgMatch.exact ? "exact" : "fuzzy", score: wgMatch.score });
      continue;
    }
    const ekMatch = bestMatch(row.name, row.equipment, everkineticSlugs);
    if (ekMatch) {
      ruled.push({ id: row.id, name: row.name, equipment: row.equipment, artSource: "everkinetic", artSlug: ekMatch.slug.slug, method: ekMatch.exact ? "exact" : "fuzzy", score: ekMatch.score });
      continue;
    }
    ambiguous.push(row);
  }

  console.log(`${rows.length} active exercises. ${ruled.length} matched by rule, ${ambiguous.length} ambiguous.`);

  let llmResults = new Map<string, { artSource: ArtSource; artSlug: string | null }>();
  if (ambiguous.length > 0 && !NO_LLM) {
    console.log(`Sending ${ambiguous.length} ambiguous exercises to ${MODEL} in one batch...`);
    llmResults = await classifyAmbiguousWithLlm(ambiguous, slugs);
  }

  const llmRows: MappedRow[] = ambiguous.map((row) => {
    const pick = NO_LLM ? null : llmResults.get(row.id);
    return {
      id: row.id,
      name: row.name,
      equipment: row.equipment,
      artSource: pick?.artSource ?? "none",
      artSlug: pick?.artSlug ?? null,
      method: NO_LLM ? "none" : pick ? "llm" : "none",
      score: 0,
    };
  });

  const allRows = [...ruled, ...llmRows];

  // Every proposed slug must exist on disk — fail loudly rather than write
  // a CSV with a dangling reference (doc item 2).
  for (const r of allRows) {
    if (r.artSlug && !slugsOnDisk.has(r.artSlug)) {
      throw new Error(`Proposed slug "${r.artSlug}" for ${r.id} (${r.name}) does not exist on disk`);
    }
  }

  // shared: more than one exercise claims the same (source, slug) pair.
  const claimCounts = new Map<string, number>();
  for (const r of allRows) {
    if (!r.artSlug) continue;
    const key = `${r.artSource}:${r.artSlug}`;
    claimCounts.set(key, (claimCounts.get(key) ?? 0) + 1);
  }

  allRows.sort((a, b) => a.name.localeCompare(b.name));

  const header = "exercise_id,name,equipment,art_source,art_slug,shared,method,score";
  const lines = allRows.map((r) => {
    const shared = r.artSlug && (claimCounts.get(`${r.artSource}:${r.artSlug}`) ?? 0) > 1 ? "y" : "n";
    return [csvField(r.id), csvField(r.name), csvField(r.equipment), r.artSource, csvField(r.artSlug), shared, r.method, r.score.toFixed(2)].join(",");
  });
  writeFileSync(OUTPUT_PATH, [header, ...lines].join("\n") + "\n");

  // ---- coverage report ------------------------------------------------
  const mapped = allRows.filter((r) => r.artSource !== "none");
  const unmapped = allRows.filter((r) => r.artSource === "none");
  console.log("");
  console.log(`COVERAGE: ${mapped.length}/${allRows.length} (${((100 * mapped.length) / allRows.length).toFixed(1)}%)`);
  console.log(`  by source: workout-guide=${mapped.filter((r) => r.artSource === "workout-guide").length}, everkinetic=${mapped.filter((r) => r.artSource === "everkinetic").length}`);
  console.log(`  by method: exact=${allRows.filter((r) => r.method === "exact").length}, fuzzy=${allRows.filter((r) => r.method === "fuzzy").length}, llm=${allRows.filter((r) => r.method === "llm").length}, none=${unmapped.length}`);
  console.log(`  shared slugs claimed by >1 exercise: ${[...claimCounts.values()].filter((c) => c > 1).length}`);

  const fuzzyRows = allRows.filter((r) => r.method === "fuzzy");
  console.log("");
  console.log(`ALL FUZZY ROWS (${fuzzyRows.length})`);
  console.log("-".repeat(60));
  for (const r of fuzzyRows) console.log(`  [${r.artSource}, score ${r.score.toFixed(2)}] ${r.name} -> ${r.artSlug}`);

  const llmPickedRows = allRows.filter((r) => r.method === "llm");
  console.log("");
  console.log(`ALL LLM ROWS (${llmPickedRows.length})`);
  console.log("-".repeat(60));
  for (const r of llmPickedRows) console.log(`  ${r.name} -> ${r.artSource === "none" ? "none" : `${r.artSource}:${r.artSlug}`}`);

  // Unmapped, sorted by history_count (most-used first) — needs Exercise +
  // SetLog counts, same transitive computation as scripts/export-exercises.ts.
  const exercises = await fetchAll<{ id: string; libraryExerciseId: string | null }>(db, "Exercise", "id, libraryExerciseId");
  const setLogs = await fetchAll<{ id: string; exerciseId: string }>(db, "SetLog", "id, exerciseId");
  const exerciseCountByLibraryId = tally(exercises, "libraryExerciseId");
  const setLogCountByExerciseId = tally(setLogs, "exerciseId");
  const exercisesByLibraryId = new Map<string, string[]>();
  for (const e of exercises) {
    if (!e.libraryExerciseId) continue;
    const list = exercisesByLibraryId.get(e.libraryExerciseId) ?? [];
    list.push(e.id);
    exercisesByLibraryId.set(e.libraryExerciseId, list);
  }
  function historyCount(libraryId: string): number {
    const direct = exerciseCountByLibraryId.get(libraryId) ?? 0;
    const transitive = (exercisesByLibraryId.get(libraryId) ?? []).reduce((sum, exId) => sum + (setLogCountByExerciseId.get(exId) ?? 0), 0);
    return direct + transitive;
  }

  const unmappedSorted = unmapped
    .map((r) => ({ ...r, historyCount: historyCount(r.id) }))
    .sort((a, b) => b.historyCount - a.historyCount);

  console.log("");
  console.log(`TOP 30 UNMAPPED (of ${unmapped.length}, by history count)`);
  console.log("-".repeat(60));
  for (const r of unmappedSorted.slice(0, 30)) console.log(`  [history ${r.historyCount}] ${r.name}`);

  console.log("");
  console.log(`Written to ${OUTPUT_PATH} (${allRows.length} rows).`);
}

main().catch((e) => {
  console.error("[map-animations] failed:", e);
  process.exit(1);
});

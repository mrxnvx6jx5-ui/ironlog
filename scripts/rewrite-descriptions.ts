/**
 * Exercise overhaul Step 2 (docs/exercise-overhaul.md): rewrites free-
 * exercise-db instructions for every active, GitHub-sourced LibraryExercise
 * (source = 'github', isArchived = false) into 3-5 short coaching cues
 * (plain Australian English, second person, no fluff) plus one common
 * mistake, via claude-haiku-4-5. Does NOT touch "LibraryExercise" — only
 * ever upserts into "ExerciseContent" (prisma/migrations/
 * exercise_overhaul_step2_content.sql).
 *
 * Batches of 20 exercises per API call, output constrained to a Zod schema
 * via Anthropic structured outputs (client.messages.parse). Retries a whole
 * batch (up to RETRIES_PER_BATCH times) if the response fails to parse
 * against the schema or is missing a result for any id in the batch.
 *
 * Caches every rewrite to data/rewrites.json, keyed by LibraryExercise.id,
 * saved after every batch. A re-run only sends exercises missing from the
 * cache to the API — so a dry run's spend is never wasted, and a failed
 * batch can be retried later without re-paying for the exercises that
 * already succeeded.
 *
 * If ANTHROPIC_API_KEY is not set, this stops immediately and prints a
 * message — it never falls back to doing the rewriting in-session.
 *
 * Two modes:
 *   - --dry-run: does the same rewriting + caching, then prints every
 *     result. Makes NO database writes.
 *   - (default): does the same, then upserts every result into
 *     "ExerciseContent" (onConflict "exerciseId" — safe to re-run).
 *
 * --sample <n>: rewrite only n randomly chosen eligible exercises (for the
 * approval dry run in Step 2 item 3 of the overhaul doc). Omit for a full
 * run over every eligible exercise.
 *
 * Usage:
 *   npx tsx --env-file=.env.local scripts/rewrite-descriptions.ts --dry-run --sample 10
 *   npx tsx --env-file=.env.local scripts/rewrite-descriptions.ts
 */

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";

const CACHE_PATH = "data/rewrites.json";
const MODEL = "claude-haiku-4-5";
const BATCH_SIZE = 20;
const RETRIES_PER_BATCH = 3;
const RETRY_DELAY_MS = 2000;

const DRY_RUN = process.argv.includes("--dry-run");
const sampleIdx = process.argv.indexOf("--sample");
const SAMPLE = sampleIdx !== -1 ? Number(process.argv[sampleIdx + 1]) : undefined;
if (sampleIdx !== -1 && (!Number.isFinite(SAMPLE) || (SAMPLE as number) <= 0)) {
  console.error("--sample requires a positive integer");
  process.exit(1);
}

type LibraryRow = { id: string; name: string; instructions: string };
type CacheEntry = { cues: string[]; commonMistake: string; model: string; generatedAt: string };
type Cache = Record<string, CacheEntry>;

function loadCache(): Cache {
  if (!existsSync(CACHE_PATH)) return {};
  return JSON.parse(readFileSync(CACHE_PATH, "utf8")) as Cache;
}
function saveCache(cache: Cache) {
  writeFileSync(CACHE_PATH, JSON.stringify(cache, null, 2) + "\n");
}

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

/** Fisher-Yates — unbiased, unlike arr.sort(() => Math.random() - 0.5). */
function shuffle<T>(arr: T[]): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const RewriteItemSchema = z.object({
  id: z.string().describe("Exactly the exercise id from the input, unchanged"),
  cues: z
    .array(z.string().min(1))
    .min(3)
    .max(5)
    .describe("3 to 5 short coaching cues, plain Australian English, second person, no fluff"),
  commonMistake: z.string().min(1).describe("One common mistake athletes make with this exercise, one sentence"),
});
const RewriteBatchSchema = z.object({ results: z.array(RewriteItemSchema) });

const SYSTEM_PROMPT = `You rewrite exercise instructions for IronLog, an Australian strength-training app.

You will be given a JSON array of exercises, each with an id, a name and its existing step-by-step instructions (sourced from a public exercise database). For EVERY exercise given, rewrite its instructions as:
- 3 to 5 short coaching cues. Plain Australian English, second person ("you"), one idea per cue, no filler words, no restating the exercise name, no numbering.
- Exactly one common mistake athletes make with this exercise, as a single sentence.

Return a result for every exercise given, in the same order, using its exact id unchanged — never invent, merge, skip or drop an id.`;

/** Sends one batch to claude-haiku-4-5, retrying the whole batch on a
 *  parse failure or a missing id — structured outputs make malformed JSON
 *  unlikely, but the parsed result can still be null (e.g. a refusal) or
 *  miss an id if the model drops one. */
async function rewriteBatch(client: Anthropic, items: LibraryRow[]): Promise<Map<string, { cues: string[]; commonMistake: string }>> {
  const userContent = JSON.stringify(items.map((i) => ({ id: i.id, name: i.name, instructions: i.instructions })));

  let lastError: unknown;
  for (let attempt = 1; attempt <= RETRIES_PER_BATCH; attempt++) {
    try {
      const response = await client.messages.parse({
        model: MODEL,
        max_tokens: 8000,
        system: SYSTEM_PROMPT,
        messages: [{ role: "user", content: userContent }],
        output_config: { format: zodOutputFormat(RewriteBatchSchema) },
      });

      if (!response.parsed_output) throw new Error("parsed_output was null (schema validation failed or the model refused)");

      const byId = new Map(response.parsed_output.results.map((r) => [r.id, { cues: r.cues, commonMistake: r.commonMistake }]));
      const missing = items.filter((i) => !byId.has(i.id));
      if (missing.length > 0) throw new Error(`missing results for ${missing.length} id(s): ${missing.map((m) => m.id).join(", ")}`);

      return byId;
    } catch (err) {
      lastError = err;
      const message = err instanceof Error ? err.message : String(err);
      console.error(`  attempt ${attempt}/${RETRIES_PER_BATCH} failed: ${message}`);
      if (attempt < RETRIES_PER_BATCH) await sleep(RETRY_DELAY_MS * attempt);
    }
  }
  const message = lastError instanceof Error ? lastError.message : String(lastError);
  throw new Error(`batch failed after ${RETRIES_PER_BATCH} attempts: ${message}`);
}

async function main() {
  if (!process.env.ANTHROPIC_API_KEY) {
    console.error("[rewrite-descriptions] ANTHROPIC_API_KEY is not set.");
    console.error("Stopping — set it in .env.local (never commit it) and re-run. No API calls were made, no database writes.");
    process.exit(1);
  }

  const db = createAdminClient();
  const { data, error } = await db
    .from("LibraryExercise")
    .select("id, name, instructions")
    .eq("source", "github")
    .eq("isArchived", false)
    .order("id", { ascending: true });
  if (error) throw new Error(`LibraryExercise: ${error.message}`);
  let eligible = (data ?? []) as LibraryRow[];

  console.log(`${eligible.length} eligible exercises (source = 'github', isArchived = false).`);

  if (SAMPLE != null) {
    eligible = shuffle(eligible).slice(0, SAMPLE);
    console.log(`--sample ${SAMPLE}: rewriting ${eligible.length} randomly chosen exercises.`);
  }

  const cache = loadCache();
  const needsRewrite = eligible.filter((e) => !cache[e.id]);
  console.log(`${eligible.length - needsRewrite.length} already cached, ${needsRewrite.length} to send to ${MODEL}.`);

  const client = new Anthropic();
  const batches = chunk(needsRewrite, BATCH_SIZE);
  const failures: Array<{ id: string; name: string; error: string }> = [];

  for (const [i, batch] of batches.entries()) {
    console.log(`Batch ${i + 1}/${batches.length} (${batch.length} exercises)...`);
    try {
      const results = await rewriteBatch(client, batch);
      for (const item of batch) {
        const r = results.get(item.id);
        if (!r) {
          failures.push({ id: item.id, name: item.name, error: "no result returned for this id" });
          continue;
        }
        cache[item.id] = { cues: r.cues, commonMistake: r.commonMistake, model: MODEL, generatedAt: new Date().toISOString() };
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      for (const item of batch) failures.push({ id: item.id, name: item.name, error: message });
    }
    saveCache(cache); // after every batch, so a later failure doesn't lose earlier spend
  }

  const results = eligible.map((e) => ({ ...e, content: cache[e.id] })).filter((e): e is LibraryRow & { content: CacheEntry } => !!e.content);

  console.log("");
  console.log("=".repeat(78));
  for (const r of results) {
    console.log(`[${r.id}] ${r.name}`);
    for (const cue of r.content.cues) console.log(`  - ${cue}`);
    console.log(`  Common mistake: ${r.content.commonMistake}`);
    console.log("");
  }

  console.log(`${results.length} of ${eligible.length} ready, ${failures.length} failed.`);
  if (failures.length > 0) {
    console.log("FAILURES:");
    for (const f of failures) console.log(`  [${f.id}] ${f.name}: ${f.error}`);
  }

  if (DRY_RUN) {
    console.log("");
    console.log("Dry run only — no database writes were made. Re-run without --dry-run after you've reviewed this.");
    return;
  }

  console.log("");
  console.log("Upserting into ExerciseContent...");
  const rows = results.map((r) => ({
    exerciseId: r.id,
    cues: r.content.cues,
    commonMistake: r.content.commonMistake,
    model: r.content.model,
    generatedAt: r.content.generatedAt,
  }));
  let written = 0;
  for (const rowBatch of chunk(rows, 200)) {
    const { error: upsertError } = await db.from("ExerciseContent").upsert(rowBatch, { onConflict: "exerciseId" });
    if (upsertError) throw new Error(`ExerciseContent upsert: ${upsertError.message}`);
    written += rowBatch.length;
  }
  console.log(`Wrote ${written} ExerciseContent rows.`);
}

main().catch((e) => {
  console.error("[rewrite-descriptions] failed:", e);
  process.exit(1);
});

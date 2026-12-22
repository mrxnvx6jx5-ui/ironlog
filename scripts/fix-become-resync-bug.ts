/**
 * One-off correction for a bug found while testing the Step 1 Part D
 * rollback script. Root cause: right after item 9 (merge) ran, apply-
 * step1-become.ts was re-executed to pick up 3 rows merge had unblocked —
 * but at that point the script had no idempotency check yet (that was
 * only added later, before item 11's run). Without it, the re-run
 * reprocessed ALL 73 already-eligible rows, not just the 3 new ones:
 *
 *   - For already-migrated rows, this recomputed legacyName/
 *     legacyDescription from their CURRENT (already-new) values instead
 *     of the true pre-overhaul originals — self-referential corruption.
 *   - The Exercise.name resync (WHERE libraryExerciseId = ourId) re-ran
 *     too, and since merge had JUST repointed every loser's exercises
 *     onto their survivors, it caught those too, overwriting their real
 *     historical name with the survivor's new one.
 *
 * Two independent fixes, both restoring from docs/exercises-before.csv
 * (the untouched Step 0 snapshot — not legacy_*, which is exactly what's
 * corrupted here):
 *
 *   1. Exercise.name — for every exercise ORIGINALLY logged under a merge
 *      loser (per docs/history-snapshot.csv), restore its name if it
 *      doesn't match what exercises-before.csv says the loser was called.
 *   2. LibraryExercise.legacyName / legacyDescription — for every become
 *      row, restore both if they don't match the true original.
 *      legacyVideoUrl is untouched: become never actually rewrites
 *      videoUrl, so there was nothing for the reprocessing to corrupt.
 *
 * Read-only except for those two UPDATEs. Nothing else changes —
 * libraryExerciseId, SetLog, is_archived, source, totals are all
 * untouched; this never touches name/category/equipment/instructions on
 * the LIVE (non-legacy) columns, since those were already correct.
 *
 * Two modes:
 *   - Default (dry run): prints every row that would change. No writes.
 *   - --execute: applies the fix.
 *
 * Usage:
 *   npx tsx scripts/fix-become-resync-bug.ts            # dry run
 *   npx tsx scripts/fix-become-resync-bug.ts --execute   # after you've reviewed the dry run
 */

import { readFileSync } from "node:fs";
import { createAdminClient } from "@/lib/supabase/admin";

const MATCHES_PATH = "docs/exercise-matches.csv";
const BEFORE_PATH = "docs/exercises-before.csv";
const HISTORY_SNAPSHOT_PATH = "docs/history-snapshot.csv";
const EXECUTE = process.argv.includes("--execute");

function splitCsvLine(line: string): string[] {
  const fields: string[] = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (inQuotes) {
      if (c === '"' && line[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') inQuotes = false;
      else field += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ",") { fields.push(field); field = ""; }
    else field += c;
  }
  fields.push(field);
  return fields;
}

function parseCsv(path: string): Array<Record<string, string>> {
  const lines = readFileSync(path, "utf8").trim().split("\n");
  const header = splitCsvLine(lines[0]);
  return lines.slice(1).map((line) => {
    const cols = splitCsvLine(line);
    const row: Record<string, string> = {};
    header.forEach((h, i) => (row[h] = cols[i] ?? ""));
    return row;
  });
}

async function main() {
  const db = createAdminClient();
  const matches = parseCsv(MATCHES_PATH);
  const before = parseCsv(BEFORE_PATH);
  const beforeById = new Map(before.map((r) => [r.id, r]));
  const snapshot = parseCsv(HISTORY_SNAPSHOT_PATH).filter((r) => r.table_name === "Exercise");

  const loserIds = matches.filter((r) => r.proposed_action.startsWith("merge_into:")).map((r) => r.our_id);

  const candidates: Array<{ exerciseId: string; loserId: string; originalName: string }> = [];
  for (const loserId of loserIds) {
    const orig = beforeById.get(loserId);
    if (!orig) continue;
    for (const s of snapshot.filter((r) => r.exercise_id === loserId)) {
      candidates.push({ exerciseId: s.row_id, loserId, originalName: orig.name });
    }
  }

  const { data: current, error } = await db
    .from("Exercise")
    .select("id, name")
    .in("id", candidates.map((c) => c.exerciseId));
  if (error) throw new Error(`Exercise: ${error.message}`);
  const currentNameById = new Map((current ?? []).map((r) => [r.id as string, r.name as string]));

  const wrong = candidates.filter((c) => currentNameById.get(c.exerciseId) !== c.originalName);

  console.log(`${EXECUTE ? "EXECUTING" : "DRY RUN"} — checked ${candidates.length} merge-loser-origin exercises`);
  console.log("=".repeat(78));
  console.log(`Wrong: ${wrong.length} (already correct: ${candidates.length - wrong.length})`);
  for (const w of wrong) {
    console.log(`  [${w.exerciseId}] (originally under loser ${w.loserId}) "${currentNameById.get(w.exerciseId)}" -> "${w.originalName}"`);
  }

  // ---- Fix 2: LibraryExercise.legacyName / legacyDescription on become rows. ----
  const becomeIds = matches.filter((r) => r.proposed_action.startsWith("become:")).map((r) => r.our_id);
  const { data: becomeCurrent, error: becomeError } = await db
    .from("LibraryExercise")
    .select("id, legacyName, legacyDescription")
    .in("id", becomeIds);
  if (becomeError) throw new Error(`LibraryExercise: ${becomeError.message}`);

  const wrongLegacy = (becomeCurrent ?? [])
    .map((row) => {
      const orig = beforeById.get(row.id as string);
      if (!orig) return null;
      const nameWrong = row.legacyName !== orig.name;
      const descWrong = (row.legacyDescription ?? "") !== orig.instructions;
      if (!nameWrong && !descWrong) return null;
      return { id: row.id as string, correctName: orig.name, correctDescription: orig.instructions, nameWrong, descWrong };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  console.log("");
  console.log(`LibraryExercise legacy_* wrong: ${wrongLegacy.length} of ${becomeIds.length} become rows`);
  for (const w of wrongLegacy) {
    console.log(`  [${w.id}] legacyName wrong=${w.nameWrong} -> "${w.correctName}", legacyDescription wrong=${w.descWrong}`);
  }

  if (!EXECUTE) {
    console.log("");
    console.log("Dry run only — no database writes were made. Re-run with --execute after you've reviewed this.");
    return;
  }

  for (const w of wrong) {
    const { error: updateError } = await db.from("Exercise").update({ name: w.originalName }).eq("id", w.exerciseId);
    if (updateError) throw new Error(`fix ${w.exerciseId}: ${updateError.message}`);
  }
  console.log(`Fixed ${wrong.length} Exercise.name rows.`);

  for (const w of wrongLegacy) {
    const { error: updateError } = await db
      .from("LibraryExercise")
      .update({ legacyName: w.correctName, legacyDescription: w.correctDescription })
      .eq("id", w.id);
    if (updateError) throw new Error(`fix legacy ${w.id}: ${updateError.message}`);
  }
  console.log(`Fixed ${wrongLegacy.length} LibraryExercise legacy_* rows.`);
}

main().catch((e) => {
  console.error("[fix-become-resync-bug] failed:", e);
  process.exit(1);
});

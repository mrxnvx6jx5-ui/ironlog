/**
 * Exercise overhaul Step 1 Part D, item 15 (docs/exercise-overhaul.md):
 * rollback. Reverses items 8-12 (apply-step1-{become,merge,legacy,archive,
 * import}.ts) using legacy_* columns, ExerciseMergeAudit, and
 * docs/exercises-before.csv. Execution order is 12, 8, 9, 11, 10 — NOT
 * step-number order, and NOT a clean reverse either. Reason: LibraryExercise.
 * name is unique, and reversing archive (11) or merge (9) means restoring a
 * row's OLD name — which, for several rows, is exactly the name a become
 * (8) row is still sitting on (that's the mirror image of the collision
 * apply-step1-become.ts hit going forward, where those same rows blocked
 * EACH OTHER until merge/archive ran first). Undoing become FIRST frees
 * every name 9 and 11 are about to ask for. legacy (10) never renames
 * anything, so it has no ordering dependency on anything else.
 *
 *   12 import  -> DELETE every source='github' row that ISN'T one of the
 *                 "become" targets (i.e. a net-new insert, not an update
 *                 of an existing row). Safe to hard-delete: these rows are
 *                 brand new and have zero history by construction — this
 *                 is undoing an INSERT, not touching anything with a
 *                 history row attached (ground rule 3 is about never
 *                 hard-deleting an exercise WITH history; these never had any).
 *    8 become  -> restores name/category/muscleGroup/equipment/instructions/
 *                 videoUrl from docs/exercises-before.csv (NOT legacy_* —
 *                 legacy_* never captured the original equipment/category,
 *                 only name/description/video per ground rule 5's literal
 *                 wording; the Step 0 export is the only complete pre-overhaul
 *                 snapshot that has them), clears source/sourceId/force/
 *                 level/mechanic/primaryMuscles/secondaryMuscles/images/
 *                 legacy_*, and resets every linked Exercise.name back to
 *                 the pre-become library name.
 *    9 merge   -> repoints every Exercise row in ExerciseMergeAudit back to
 *                 oldExerciseId, restores each loser's name from legacyName,
 *                 isArchived = false, then DELETES the audit rows for the
 *                 merges being reversed (they're describing a repoint that
 *                 no longer exists — see the chat response for why this,
 *                 not keeping them, is the right call for an actual rollback
 *                 as opposed to the long-term retention in "Later: cleanup").
 *   11 archive -> isArchived = false for every zero-history row item 11
 *                 touched (identified as isArchived AND source IS NULL AND
 *                 not a merge loser); restores the 57 renamed ones from
 *                 legacyName.
 *   10 legacy  -> source = NULL, isArchived = false for every source='legacy' row.
 *
 * Which ids belong to which bucket is read from docs/exercise-matches.csv
 * (the become/merge_into/keep_legacy partition that was actually applied)
 * plus the live ExerciseMergeAudit table (to tell a "become" source=github
 * row apart from an "import" source=github row — both have a non-null
 * sourceId, but only become rows are also a become: target in the CSV).
 *
 * Two modes:
 *   - Default (dry run): prints exactly what would change, per step, with
 *     counts. No database writes.
 *   - --execute: runs it for real, in the order above.
 *
 * Usage:
 *   npx tsx scripts/rollback-step1-part-c.ts            # dry run
 *   npx tsx scripts/rollback-step1-part-c.ts --execute   # after you've reviewed the dry run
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

async function main() {
  const db = createAdminClient();
  const matches = parseCsv(MATCHES_PATH);
  const before = parseCsv(BEFORE_PATH);
  const beforeById = new Map(before.map((r) => [r.id, r]));

  const becomeIds = new Set(matches.filter((r) => r.proposed_action.startsWith("become:")).map((r) => r.our_id));
  const keepLegacyIds = new Set(matches.filter((r) => r.proposed_action === "keep_legacy").map((r) => r.our_id));

  // Which Exercise rows ORIGINALLY (pre-overhaul) pointed at each become id —
  // from the Step 0 snapshot, not the live libraryExerciseId. A become row's
  // own exercises never move, but a merge loser's exercises get REPOINTED
  // onto a become survivor by the forward pipeline, and un-repointing that
  // is step 9's job, not step 8's — resyncing by CURRENT libraryExerciseId
  // would catch those too (whichever of 8/9 runs first always has this
  // problem one way or the other), stomping their name with the become
  // row's name right before step 9 repoints them away again.
  const originalExerciseIdsByLibraryId = new Map<string, string[]>();
  for (const r of parseCsv(HISTORY_SNAPSHOT_PATH)) {
    if (r.table_name !== "Exercise") continue;
    const list = originalExerciseIdsByLibraryId.get(r.exercise_id) ?? [];
    list.push(r.row_id);
    originalExerciseIdsByLibraryId.set(r.exercise_id, list);
  }

  const audit = await fetchAll<{ id: string; rowId: string; oldExerciseId: string; newExerciseId: string }>(
    db,
    "ExerciseMergeAudit",
    "id, rowId, oldExerciseId, newExerciseId",
  );
  const loserIds = new Set(audit.map((a) => a.oldExerciseId));

  const allLibrary = await fetchAll<{ id: string; name: string; source: string | null; isArchived: boolean; sourceId: string | null }>(
    db,
    "LibraryExercise",
    "id, name, source, isArchived, sourceId",
  );

  // ---- 12. Import rows: source='github', NOT a become target. ----
  const importedRows = allLibrary.filter((r) => r.source === "github" && !becomeIds.has(r.id));

  // ---- 11. Archive rows: isArchived, source IS NULL, not a merge loser. ----
  const archivedRows = allLibrary.filter((r) => r.isArchived && r.source == null && !loserIds.has(r.id));

  // ---- 10. Legacy rows: source='legacy'. ----
  const legacyRows = allLibrary.filter((r) => r.source === "legacy");
  if (legacyRows.length !== keepLegacyIds.size) {
    console.warn(`WARNING: ${legacyRows.length} source='legacy' rows in DB but ${keepLegacyIds.size} keep_legacy rows in CSV — investigate before trusting this rollback.`);
  }

  // ---- 9. Merge losers: distinct oldExerciseId in the audit table. ----
  const loserRows = allLibrary.filter((r) => loserIds.has(r.id));

  // ---- 8. Become rows. ----
  const becomeRows = allLibrary.filter((r) => becomeIds.has(r.id));

  console.log(`${EXECUTE ? "EXECUTING" : "DRY RUN"} — rollback of Step 1 Part C`);
  console.log("Execution order: 12, 8, 9, 11, 10 — NOT step-number order. See the");
  console.log("script's own comment above the become block for why.");
  console.log("=".repeat(78));
  console.log(`12. import  -> delete ${importedRows.length} rows`);
  console.log(` 8. become  -> restore ${becomeRows.length} rows from ${BEFORE_PATH}, resync their linked Exercise.name`);
  console.log(` 9. merge   -> repoint ${audit.length} Exercise rows back, restore ${loserRows.length} loser names, delete ${audit.length} audit rows`);
  console.log(`11. archive -> isArchived=false on ${archivedRows.length} rows`);
  console.log(`10. legacy  -> source=NULL, isArchived=false on ${legacyRows.length} rows`);
  console.log("");

  if (!EXECUTE) {
    console.log("Dry run only — no database writes were made. Re-run with --execute after you've reviewed this.");
    return;
  }

  // 12. Import — verify zero history before deleting, then delete.
  for (const row of importedRows) {
    const { count } = await db.from("Exercise").select("*", { count: "exact", head: true }).eq("libraryExerciseId", row.id);
    if ((count ?? 0) > 0) throw new Error(`Refusing to delete imported row ${row.id} ("${row.name}") — it has ${count} Exercise row(s) referencing it. This should never happen.`);
  }
  // Chunked — a single .in() with 800+ ids built a query string too large
  // for the proxy in front of Supabase's REST API ("Request headers too
  // large"), found running this against the test project.
  const DELETE_CHUNK = 100;
  for (let i = 0; i < importedRows.length; i += DELETE_CHUNK) {
    const chunk = importedRows.slice(i, i + DELETE_CHUNK).map((r) => r.id);
    const { error } = await db.from("LibraryExercise").delete().in("id", chunk);
    if (error) throw new Error(`delete imports (chunk starting at ${i}): ${error.message}`);
  }
  console.log(`12. Deleted ${importedRows.length} imported rows.`);

  // 8. Become — restore from docs/exercises-before.csv, resync Exercise.name.
  // Runs BEFORE 9/11 on purpose, even though it undoes a LATER forward step:
  // a become row's NEW name is exactly what a merge loser (9) or an
  // archived zero-history row (11) needs to reclaim on the way back. The
  // forward pipeline hit the mirror image of this (item 8 blocked on
  // collisions with not-yet-archived/merged rows); reversing in pure
  // step-number order hits it again in the other direction. Restoring
  // become FIRST frees every name 9/11 are about to ask for.
  for (const row of becomeRows) {
    const orig = beforeById.get(row.id);
    if (!orig) throw new Error(`No docs/exercises-before.csv row for become id ${row.id} — cannot restore.`);
    const { error } = await db
      .from("LibraryExercise")
      .update({
        name: orig.name,
        category: orig.category,
        muscleGroup: orig.muscleGroup,
        equipment: orig.equipment || null,
        instructions: orig.instructions,
        videoUrl: orig.videoUrl || null,
        source: null,
        sourceId: null,
        force: null,
        level: null,
        mechanic: null,
        primaryMuscles: [],
        secondaryMuscles: [],
        images: [],
        legacyName: null,
        legacyDescription: null,
        legacyVideoUrl: null,
      })
      .eq("id", row.id);
    if (error) throw new Error(`restore become ${row.id}: ${error.message}`);
    const originalExerciseIds = originalExerciseIdsByLibraryId.get(row.id) ?? [];
    if (originalExerciseIds.length > 0) {
      const { error: exError } = await db.from("Exercise").update({ name: orig.name }).in("id", originalExerciseIds);
      if (exError) throw new Error(`resync Exercise.name for ${row.id}: ${exError.message}`);
    }
  }
  console.log(`8. Restored ${becomeRows.length} become rows and their originally-linked Exercise.name.`);

  // 9. Merge — repoint Exercise rows back, restore loser names, delete audit.
  for (const a of audit) {
    const { error } = await db.from("Exercise").update({ libraryExerciseId: a.oldExerciseId }).eq("id", a.rowId);
    if (error) throw new Error(`repoint ${a.rowId}: ${error.message}`);
  }
  for (const row of loserRows) {
    const orig = beforeById.get(row.id);
    const update: Record<string, unknown> = { isArchived: false, legacyName: null };
    if (orig) update.name = orig.name;
    const { error } = await db.from("LibraryExercise").update(update).eq("id", row.id);
    if (error) throw new Error(`unmerge ${row.id}: ${error.message}`);
  }
  if (audit.length > 0) {
    const { error } = await db.from("ExerciseMergeAudit").delete().in("id", audit.map((a) => a.id));
    if (error) throw new Error(`clear audit: ${error.message}`);
  }
  console.log(`9. Repointed ${audit.length} Exercise rows, restored ${loserRows.length} loser names, cleared ${audit.length} audit rows.`);

  // 11. Archive — restore legacyName where set, clear isArchived.
  for (const row of archivedRows) {
    const orig = beforeById.get(row.id);
    const update: Record<string, unknown> = { isArchived: false };
    if (orig && row.name !== orig.name) { update.name = orig.name; update.legacyName = null; }
    const { error } = await db.from("LibraryExercise").update(update).eq("id", row.id);
    if (error) throw new Error(`unarchive ${row.id}: ${error.message}`);
  }
  console.log(`11. Restored ${archivedRows.length} archived rows.`);

  // 10. Legacy — clear source/isArchived. No rename involved, so no
  // ordering dependency on anything else.
  if (legacyRows.length > 0) {
    const { error } = await db.from("LibraryExercise").update({ source: null, isArchived: false }).in("id", legacyRows.map((r) => r.id));
    if (error) throw new Error(`unlegacy: ${error.message}`);
  }
  console.log(`10. Restored ${legacyRows.length} legacy rows.`);

  console.log("");
  console.log("Rollback complete. Run verify-history and compare against docs/baseline-history.txt.");
}

main().catch((e) => {
  console.error("[rollback-step1-part-c] failed:", e);
  process.exit(1);
});

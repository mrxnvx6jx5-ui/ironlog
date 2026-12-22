/**
 * Exercise overhaul Step 1 Part C, item 9 (docs/exercise-overhaul.md):
 * merges. For every row in docs/exercise-matches.csv with proposed_action
 * = merge_into:<survivor_id>, this:
 *   - repoints every Exercise row whose libraryExerciseId is the loser onto
 *     the survivor (SetLog is untouched — it points at Exercise.id, which
 *     never changes here, not at LibraryExercise.id)
 *   - writes one ExerciseMergeAudit row per repointed Exercise, recording
 *     old_exercise_id (loser) -> new_exercise_id (survivor), so it's
 *     reversible (ground rule 4)
 *   - sets is_archived = true on the loser
 *   - renames the loser to "<original name> (archived)", after saving the
 *     original to legacyName — decided with the user after item 8 found 3
 *     of these losers still holding the EXACT name their own survivor
 *     needs to become: LibraryExercise.name is unique, and merging alone
 *     (repoint + archive) never frees the name, so the survivor's rename
 *     would stay permanently blocked otherwise. Applied to every loser
 *     unconditionally, not just the 3 known collisions: every loser in a
 *     group matched the SAME github exercise as its survivor, so the name
 *     is a likely near-duplicate across the board, not a one-off risk.
 *     The row stays fully recoverable — legacyName holds the untouched
 *     original — and nothing reads a merged/archived row's name for
 *     display (history reads the already-denormalised Exercise.name;
 *     library browse/pickers already filter is_archived = false).
 *
 * "One transaction per merge" (ground rule) — each LOSER gets its own
 * BEGIN/COMMIT block in the generated file, not one transaction for
 * everything: a failure merging one loser doesn't block the others.
 *
 * Two modes:
 *   - Default (dry run): writes the generated SQL to
 *     prisma/migrations/exercise_overhaul_step1_part_c_merge.sql and
 *     prints a before/after summary, including exactly which Exercise
 *     rows move and how many audit rows that creates. No database writes.
 *   - --execute: runs that generated SQL via `prisma db execute`.
 *
 * Usage:
 *   npx tsx scripts/apply-step1-merge.ts            # dry run
 *   npx tsx scripts/apply-step1-merge.ts --execute    # after you've reviewed the dry run
 */

import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { createAdminClient } from "@/lib/supabase/admin";

const MATCHES_PATH = "docs/exercise-matches.csv";
const SQL_PATH = "prisma/migrations/exercise_overhaul_step1_part_c_merge.sql";
const MERGE_MAP_PATH = "docs/exercise-merge-map.csv";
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

function sqlString(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

/** loser our_id -> survivor our_id, for every merge_into row. */
function readMergeRows(): Array<{ loserId: string; survivorId: string }> {
  const lines = readFileSync(MATCHES_PATH, "utf8").trim().split("\n");
  const header = splitCsvLine(lines[0]);
  const idx = (c: string) => header.indexOf(c);
  const rows: Array<{ loserId: string; survivorId: string }> = [];
  for (const line of lines.slice(1)) {
    const cols = splitCsvLine(line);
    const action = cols[idx("proposed_action")];
    if (!action?.startsWith("merge_into:")) continue;
    rows.push({ loserId: cols[idx("our_id")], survivorId: action.slice("merge_into:".length) });
  }
  return rows;
}

async function main() {
  const mergeRows = readMergeRows();
  const db = createAdminClient();

  const { data: loserRows, error: loserError } = await db
    .from("LibraryExercise")
    .select("id, name, isArchived")
    .in("id", mergeRows.map((r) => r.loserId));
  if (loserError) throw new Error(`LibraryExercise: ${loserError.message}`);
  const loserById = new Map((loserRows ?? []).map((r) => [r.id as string, r.name as string]));

  // Idempotency: a loser that's already isArchived has already been merged
  // — re-running would double-append "(archived)" and re-repoint exercises
  // that have already moved (harmless on its own, but the double-rename
  // isn't, and there's no reason to ever reprocess a done merge).
  const alreadyDoneIds = new Set((loserRows ?? []).filter((r) => r.isArchived).map((r) => r.id as string));
  const pendingMergeRows = mergeRows.filter((r) => !alreadyDoneIds.has(r.loserId));

  const sqlBlocks: string[] = [];
  const summary: string[] = [];
  let totalRepointed = 0;

  for (const { loserId, survivorId } of pendingMergeRows) {
    const loserName = loserById.get(loserId);
    if (!loserName) throw new Error(`LibraryExercise ${loserId} not found (csv is stale?)`);

    const { data: exRows, error: exError } = await db
      .from("Exercise")
      .select("id")
      .eq("libraryExerciseId", loserId);
    if (exError) throw new Error(`Exercise: ${exError.message}`);
    const exerciseIds = (exRows ?? []).map((r) => r.id as string);
    totalRepointed += exerciseIds.length;

    const statements: string[] = [];
    for (const exId of exerciseIds) {
      statements.push(`UPDATE "Exercise" SET "libraryExerciseId" = ${sqlString(survivorId)} WHERE "id" = ${sqlString(exId)};`);
      statements.push(
        `INSERT INTO "ExerciseMergeAudit" ("tableName", "rowId", "oldExerciseId", "newExerciseId") VALUES ('Exercise', ${sqlString(exId)}, ${sqlString(loserId)}, ${sqlString(survivorId)});`,
      );
    }
    statements.push(
      `UPDATE "LibraryExercise" SET "legacyName" = ${sqlString(loserName)}, "name" = ${sqlString(`${loserName} (archived)`)}, "isArchived" = true WHERE "id" = ${sqlString(loserId)};`,
    );

    sqlBlocks.push(`-- Merge ${loserId} ("${loserName}") -> ${survivorId}\nBEGIN;\n\n${statements.join("\n")}\n\nCOMMIT;`);
    summary.push(
      `  [${loserId}] "${loserName}" -> merged into [${survivorId}] — ${exerciseIds.length} Exercise row(s) repointed, renamed to "${loserName} (archived)", is_archived = true`,
    );
  }

  const sqlFile =
    `-- Exercise overhaul Step 1 Part C item 9: merges.\n` +
    `-- GENERATED by scripts/apply-step1-merge.ts from docs/exercise-matches.csv\n` +
    `-- (${pendingMergeRows.length} of ${mergeRows.length} merge_into rows — ${alreadyDoneIds.size} already\n` +
    `-- done, skipped as no-ops). Do not hand-edit — re-run the generator.\n` +
    `-- One transaction PER MERGE (ground rule) — a failure on one loser\n` +
    `-- doesn't roll back the others.\n` +
    `--   npx prisma db execute --file ${SQL_PATH}\n\n` +
    (sqlBlocks.length > 0 ? sqlBlocks.join("\n\n") + "\n" : "-- Nothing pending.\n");
  writeFileSync(SQL_PATH, sqlFile);

  // For verify-history --merge-map (ground rule 7 / item 9's own instruction
  // to run it with --merge-map after). old_exercise_id,new_exercise_id —
  // written every run (dry run included) since it's just a derived view of
  // the approved CSV, not a database write.
  writeFileSync(
    MERGE_MAP_PATH,
    ["old_exercise_id,new_exercise_id", ...mergeRows.map((r) => `${r.loserId},${r.survivorId}`)].join("\n") + "\n",
  );

  console.log(
    `${EXECUTE ? "EXECUTING" : "DRY RUN"} — ${pendingMergeRows.length} of ${mergeRows.length} merges ` +
      `(${alreadyDoneIds.size} already done), ${totalRepointed} Exercise rows to repoint`,
  );
  console.log("=".repeat(78));
  console.log(summary.join("\n"));
  console.log("");
  console.log(`Generated SQL written to ${SQL_PATH} (${pendingMergeRows.length} transactions).`);
  console.log(`Merge map written to ${MERGE_MAP_PATH} — pass it to verify-history --merge-map after running.`);

  if (!EXECUTE) {
    console.log("");
    console.log("Dry run only — no database writes were made. Re-run with --execute after you've reviewed this.");
    return;
  }

  console.log("");
  console.log("Running generated SQL...");
  execFileSync("npx", ["prisma", "db", "execute", "--file", SQL_PATH], { stdio: "inherit" });
  console.log("Done.");
}

main().catch((e) => {
  console.error("[apply-step1-merge] failed:", e);
  process.exit(1);
});

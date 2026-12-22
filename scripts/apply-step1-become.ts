/**
 * Exercise overhaul Step 1 Part C, item 8 (docs/exercise-overhaul.md):
 * in-place "become" updates. For every row in docs/exercise-matches.csv
 * with proposed_action = become:<github_id>, this:
 *   - copies the row's current name/instructions/videoUrl into
 *     legacyName/legacyDescription/legacyVideoUrl (ground rule 5)
 *   - overwrites name + the GitHub fields, sets source='github',
 *     sourceId=<github_id> — id is never touched (ground rule 2)
 *   - updates every Exercise.name that denormalises this row's OLD name
 *     (the Step 0 name-based reference), so it doesn't go stale — scoped
 *     to the ORIGINAL pre-overhaul set of exercise ids (docs/history-
 *     snapshot.csv), not a live libraryExerciseId match: a row delayed by
 *     a name collision can run its first "become" AFTER a merge has
 *     already repointed some other exercise onto it, and a live-FK WHERE
 *     clause would wrongly rename that one too (found on the real run;
 *     see scripts/fix-become-resync-bug.ts for the production fix)
 *   - checks MalvernFcSession.sections for an exercise name matching this
 *     row's OLD name (the OTHER Step 0 name-based reference) and would
 *     update it too — currently a no-op, see verify-history's name-based
 *     orphan check from Step 0: none of its 15 names match any current
 *     LibraryExercise.name today, so none can match an old name either.
 *
 * Vocabulary mapping (judgment calls — flagged, not silently decided):
 *   - equipment/category are EXISTING columns other code branches on
 *     directly (src/lib/workout/extras.ts checks category === "mobility"/
 *     "olympic" and equipment === "barbell"/"bodyweight"; the AI route
 *     gates on the same 7 equipment values). Writing the GitHub dataset's
 *     raw vocab into them would silently break that logic. So this script
 *     MAPS github equipment/category into our existing vocab (see
 *     EQUIPMENT_MAP / CATEGORY_MAP below) rather than copying verbatim.
 *   - "strongman" has no obviously-correct mapping (farmer's carries, sled
 *     work — conditioning-flavoured strength). Mapped to "conditioning".
 *     Worth a second look by a human, not a hill to assume alone.
 *   - github equipment with no sane match (medicine ball, exercise ball,
 *     foam roll, "other", null) maps to null — honest "unknown" rather
 *     than a forced guess, consistent with the column already being
 *     optional.
 *   - instructions (GitHub: string[] of steps; ours: a single text field
 *     rendered with `white-space: pre-wrap`) becomes a numbered, newline-
 *     joined list — renders as a real step list in the UI as-is.
 *
 * Two modes:
 *   - Default (dry run): writes the generated SQL to
 *     prisma/migrations/exercise_overhaul_step1_part_c_become.sql and
 *     prints a before/after summary. Makes NO database writes.
 *   - --execute: runs that generated SQL file via `prisma db execute`,
 *     then applies the (currently empty) MalvernFcSession name-reference
 *     fix via the admin client. Run the default mode first and read its
 *     output before ever passing --execute (ground rule 9).
 *
 * Usage:
 *   npx tsx scripts/apply-step1-become.ts            # dry run
 *   npx tsx scripts/apply-step1-become.ts --execute   # after you've reviewed the dry run
 */

import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { createAdminClient } from "@/lib/supabase/admin";

const MATCHES_PATH = "docs/exercise-matches.csv";
const DATASET_PATH = "data/free-exercise-db/exercises.json";
const HISTORY_SNAPSHOT_PATH = "docs/history-snapshot.csv";
const SQL_PATH = "prisma/migrations/exercise_overhaul_step1_part_c_become.sql";

const EXECUTE = process.argv.includes("--execute");

type DatasetExercise = {
  id: string;
  name: string;
  force: string | null;
  level: string | null;
  mechanic: string | null;
  equipment: string | null;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  instructions: string[];
  category: string;
  images: string[];
};

const EQUIPMENT_MAP: Record<string, string> = {
  "body only": "bodyweight",
  barbell: "barbell",
  dumbbell: "dumbbell",
  cable: "cable",
  machine: "machine",
  kettlebells: "kettlebell",
  bands: "bands",
  "e-z curl bar": "barbell",
};

const CATEGORY_MAP: Record<string, string> = {
  strength: "resistance",
  stretching: "mobility",
  plyometrics: "plyometric",
  strongman: "conditioning", // judgment call — see file header
  powerlifting: "resistance",
  cardio: "cardio",
  "olympic weightlifting": "olympic",
};

function mapEquipment(raw: string | null): string | null {
  if (!raw) return null;
  return EQUIPMENT_MAP[raw.toLowerCase()] ?? null;
}

function mapCategory(raw: string): string {
  const mapped = CATEGORY_MAP[raw.toLowerCase()];
  if (!mapped) throw new Error(`No category mapping for github category "${raw}" — add one to CATEGORY_MAP`);
  return mapped;
}

function sqlString(value: string | null): string {
  if (value == null) return "NULL";
  return `'${value.replace(/'/g, "''")}'`;
}

function sqlStringArray(values: string[]): string {
  if (values.length === 0) return "ARRAY[]::text[]";
  return `ARRAY[${values.map((v) => sqlString(v)).join(", ")}]::text[]`;
}

function formatInstructions(steps: string[]): string {
  return steps.map((s, i) => `${i + 1}. ${s}`).join("\n");
}

/** Splits one CSV line into fields, honouring double-quoted fields that may
 *  contain a comma (e.g. github_name "Jogging, Treadmill") — a plain
 *  line.split(",") would misalign every column after one of those. */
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

/** our_id -> github_id, for every row whose proposed_action is become:<id>. */
function readBecomeRows(): Array<{ ourId: string; ourName: string; githubId: string }> {
  const lines = readFileSync(MATCHES_PATH, "utf8").trim().split("\n");
  const header = splitCsvLine(lines[0]);
  const idx = (col: string) => header.indexOf(col);
  const rows: Array<{ ourId: string; ourName: string; githubId: string }> = [];
  for (const line of lines.slice(1)) {
    const cols = splitCsvLine(line);
    const action = cols[idx("proposed_action")];
    if (!action?.startsWith("become:")) continue;
    rows.push({ ourId: cols[idx("our_id")], ourName: cols[idx("our_name")], githubId: action.slice("become:".length) });
  }
  return rows;
}

/** our_id -> the Exercise row ids that ORIGINALLY (pre-overhaul) pointed at
 *  it, from the Step 0 snapshot — NOT the live libraryExerciseId. A become
 *  row processed for the first time AFTER a merge has already repointed
 *  some OTHER exercise onto it (exactly what happens to a row that was
 *  initially blocked by a name collision, per the skip logic below) would
 *  otherwise have its resync catch that other exercise too, overwriting
 *  its real historical name with this row's new one — found the hard way
 *  on the real run; see scripts/fix-become-resync-bug.ts. */
function readOriginalExerciseIds(): Map<string, string[]> {
  const lines = readFileSync(HISTORY_SNAPSHOT_PATH, "utf8").trim().split("\n");
  const header = splitCsvLine(lines[0]);
  const idx = (c: string) => header.indexOf(c);
  const map = new Map<string, string[]>();
  for (const line of lines.slice(1)) {
    const cols = splitCsvLine(line);
    if (cols[idx("table_name")] !== "Exercise") continue;
    const libId = cols[idx("exercise_id")];
    const list = map.get(libId) ?? [];
    list.push(cols[idx("row_id")]);
    map.set(libId, list);
  }
  return map;
}

async function main() {
  const becomeRows = readBecomeRows();
  const dataset = JSON.parse(readFileSync(DATASET_PATH, "utf8")) as DatasetExercise[];
  const datasetById = new Map(dataset.map((d) => [d.id, d]));
  const originalExerciseIdsByLibraryId = readOriginalExerciseIds();

  const db = createAdminClient();
  const { data: currentRows, error } = await db
    .from("LibraryExercise")
    .select("id, name, instructions, videoUrl, equipment, category, source, sourceId")
    .in("id", becomeRows.map((r) => r.ourId));
  if (error) throw new Error(`LibraryExercise: ${error.message}`);
  const currentById = new Map((currentRows ?? []).map((r) => [r.id as string, r]));

  // Re-running this script must be safe: a row already migrated (source =
  // 'github', sourceId = this row's own github_id) is skipped rather than
  // reapplied — reapplying would read its CURRENT (already-new) name/
  // instructions/videoUrl as though they were the pre-migration originals
  // and stomp the real legacyName with the new name. This is what makes it
  // safe to re-run after item 9/11 unblock a previously name-collided row
  // without corrupting everything already done in an earlier run.
  const alreadyDone = becomeRows.filter(({ ourId, githubId }) => {
    const current = currentById.get(ourId);
    return current?.source === "github" && current?.sourceId === githubId;
  });
  const pending = becomeRows.filter((r) => !alreadyDone.includes(r));

  // name is UNIQUE. A become row's target name can collide with some OTHER
  // row that currently holds it — most often a merge_into loser that hasn't
  // been archived/renamed yet (item 9 hasn't run), or an unrelated
  // zero-history row nobody's touched. Skip those here rather than letting
  // the whole transaction fail outright; report them so they can be resolved
  // deliberately (see docs/exercise-match-report.txt / the chat response).
  const { data: allRows, error: allError } = await db.from("LibraryExercise").select("id, name");
  if (allError) throw new Error(`LibraryExercise (full name check): ${allError.message}`);
  const idByName = new Map((allRows ?? []).map((r) => [r.name as string, r.id as string]));

  const skipped: Array<{ ourId: string; ourName: string; newName: string; heldBy: string }> = [];
  const applicable = pending.filter(({ ourId, githubId }) => {
    const github = datasetById.get(githubId);
    if (!github) return true; // let the missing-dataset-entry error surface below
    const holder = idByName.get(github.name);
    if (holder && holder !== ourId) {
      skipped.push({ ourId, ourName: currentById.get(ourId)?.name as string, newName: github.name, heldBy: holder });
      return false;
    }
    return true;
  });

  const sqlStatements: string[] = [];
  const summary: string[] = [];
  const oldNameByOurId = new Map<string, string>();

  for (const { ourId, githubId } of applicable) {
    const current = currentById.get(ourId);
    const github = datasetById.get(githubId);
    if (!current) throw new Error(`LibraryExercise ${ourId} not found (csv is stale — re-run match-exercises?)`);
    if (!github) throw new Error(`Dataset entry ${githubId} not found (csv is stale — re-fetch the dataset?)`);

    oldNameByOurId.set(ourId, current.name as string);
    const newEquipment = mapEquipment(github.equipment);
    const newCategory = mapCategory(github.category);
    const newInstructions = formatInstructions(github.instructions);

    sqlStatements.push(
      `UPDATE "LibraryExercise" SET\n` +
        `  "legacyName" = ${sqlString(current.name as string)},\n` +
        `  "legacyDescription" = ${sqlString(current.instructions as string)},\n` +
        `  "legacyVideoUrl" = ${sqlString((current.videoUrl as string | null) ?? null)},\n` +
        `  "name" = ${sqlString(github.name)},\n` +
        `  "instructions" = ${sqlString(newInstructions)},\n` +
        `  "equipment" = ${sqlString(newEquipment)},\n` +
        `  "category" = ${sqlString(newCategory)},\n` +
        `  "force" = ${sqlString(github.force)},\n` +
        `  "level" = ${sqlString(github.level)},\n` +
        `  "mechanic" = ${sqlString(github.mechanic)},\n` +
        `  "primaryMuscles" = ${sqlStringArray(github.primaryMuscles ?? [])},\n` +
        `  "secondaryMuscles" = ${sqlStringArray(github.secondaryMuscles ?? [])},\n` +
        `  "images" = ${sqlStringArray(github.images ?? [])},\n` +
        `  "source" = 'github',\n` +
        `  "sourceId" = ${sqlString(githubId)}\n` +
        `WHERE "id" = ${sqlString(ourId)};`,
    );
    // Scoped to the ORIGINAL exercise ids (see readOriginalExerciseIds),
    // never a live libraryExerciseId match — a merge that ran before this
    // row's first "become" run (exactly what happens to a collision-
    // delayed row) can have already repointed some OTHER exercise onto
    // ourId, and a live-FK WHERE clause would wrongly catch it too.
    const originalExerciseIds = originalExerciseIdsByLibraryId.get(ourId) ?? [];
    if (originalExerciseIds.length > 0) {
      sqlStatements.push(
        `UPDATE "Exercise" SET "name" = ${sqlString(github.name)} WHERE "id" IN (${originalExerciseIds.map(sqlString).join(", ")}) AND "name" <> ${sqlString(github.name)};`,
      );
    }

    summary.push(
      `  [${ourId}] "${current.name}" -> "${github.name}"  (source_id=${githubId}, equipment: ${current.equipment ?? "(none)"} -> ${newEquipment ?? "(none)"}, category: ${current.category} -> ${newCategory})`,
    );
  }

  const sqlFile =
    `-- Exercise overhaul Step 1 Part C item 8: in-place "become" updates.\n` +
    `-- GENERATED by scripts/apply-step1-become.ts from docs/exercise-matches.csv\n` +
    `-- (${applicable.length} of ${becomeRows.length} become rows — ${skipped.length} skipped on a name\n` +
    `-- collision, see the script's own run output) and data/free-exercise-db/\n` +
    `-- exercises.json. Do not hand-edit — re-run the generator instead.\n` +
    `-- One transaction: if anything fails, nothing changes.\n` +
    `--   npx prisma db execute --file ${SQL_PATH}\n\n` +
    `BEGIN;\n\n${sqlStatements.join("\n\n")}\n\nCOMMIT;\n`;
  writeFileSync(SQL_PATH, sqlFile);

  console.log(
    `${EXECUTE ? "EXECUTING" : "DRY RUN"} — ${applicable.length} of ${becomeRows.length} "become" rows ` +
      `(${alreadyDone.length} already done, skipped as no-ops)`,
  );
  console.log("=".repeat(78));
  console.log(summary.join("\n"));
  console.log("");
  if (skipped.length > 0) {
    console.log(`SKIPPED ${skipped.length} rows — target name already held by a DIFFERENT row:`);
    for (const s of skipped) {
      console.log(`  [${s.ourId}] "${s.ourName}" -> "${s.newName}" — held by ${s.heldBy}`);
    }
    console.log("");
  }
  console.log(`Generated SQL written to ${SQL_PATH} (${sqlStatements.length} statements, 1 transaction).`);

  // MalvernFcSession name-reference check — read-only unless --execute AND a
  // match is actually found. Currently expected to find nothing (see file
  // header), but written to actually do the update if that ever changes.
  const { data: malvernRows, error: malvernError } = await db.from("MalvernFcSession").select("id, sections");
  if (malvernError) throw new Error(`MalvernFcSession: ${malvernError.message}`);
  let malvernChanges = 0;
  for (const row of malvernRows ?? []) {
    const sections = (row.sections ?? []) as Array<{ name: string; exercises: Array<{ name: string }> }>;
    let changed = false;
    for (const sec of sections) {
      for (const ex of sec.exercises ?? []) {
        for (const [ourId, oldName] of oldNameByOurId) {
          if (ex.name === oldName) {
            const github = datasetById.get(applicable.find((r) => r.ourId === ourId)!.githubId)!;
            console.log(`MalvernFcSession ${row.id}, section "${sec.name}": "${ex.name}" -> "${github.name}"`);
            if (EXECUTE) ex.name = github.name;
            changed = true;
            malvernChanges++;
          }
        }
      }
    }
    if (changed && EXECUTE) {
      const { error: updateError } = await db.from("MalvernFcSession").update({ sections }).eq("id", row.id);
      if (updateError) throw new Error(`MalvernFcSession update: ${updateError.message}`);
    }
  }
  console.log(`MalvernFcSession name references updated: ${malvernChanges}`);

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
  console.error("[apply-step1-become] failed:", e);
  process.exit(1);
});

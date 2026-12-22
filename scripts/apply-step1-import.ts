/**
 * Exercise overhaul Step 1 Part C, item 12 (docs/exercise-overhaul.md):
 * import. Inserts every free-exercise-db entry in an APPROVED category
 * that isn't already a sourceId (i.e. wasn't already claimed by a "become"
 * update in item 8) as a brand-new LibraryExercise row, source = 'github'.
 *
 * Approved categories (confirmed with the user after Part A's category
 * report): strength, stretching, cardio, plyometrics, powerlifting,
 * olympic weightlifting. Excluded: strongman (equipment-heavy, uncommon in
 * a standard gym).
 *
 * Vocabulary mapping — same reasoning as apply-step1-become.ts: category/
 * equipment are mapped onto this schema's existing vocab, not copied raw,
 * since src/lib/workout/extras.ts and the AI route branch on specific
 * values. muscleGroup (mandatory, NOT NULL, no column for it on the GitHub
 * side) is derived from primaryMuscles: 3+ primary muscles listed means a
 * genuinely multi-joint/full-body lift (e.g. a deadlift's glutes+hamstrings+
 * quads) -> 'full_body'; otherwise the first primary muscle, mapped to our
 * vocab. A judgment call, not a documented GitHub field — flagged, not
 * hidden.
 *
 * No name collisions expected: item 11's archive step already renamed
 * every zero-history row whose name collided with ANY dataset entry (not
 * just approved categories) specifically so this step wouldn't hit this
 * same problem again. Checked again here anyway, defensively — ground
 * rule 9 is dry run first for a reason.
 *
 * Two modes:
 *   - Default (dry run): writes the generated SQL to
 *     prisma/migrations/exercise_overhaul_step1_part_c_import.sql and
 *     prints counts per category + any unexpected collision. No writes.
 *   - --execute: runs that generated SQL via `prisma db execute`.
 *
 * Usage:
 *   npx tsx scripts/apply-step1-import.ts            # dry run
 *   npx tsx scripts/apply-step1-import.ts --execute   # after you've reviewed the dry run
 */

import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { createAdminClient } from "@/lib/supabase/admin";

const DATASET_PATH = "data/free-exercise-db/exercises.json";
const SQL_PATH = "prisma/migrations/exercise_overhaul_step1_part_c_import.sql";
const EXECUTE = process.argv.includes("--execute");

const APPROVED_CATEGORIES = new Set([
  "strength",
  "stretching",
  "cardio",
  "plyometrics",
  "powerlifting",
  "olympic weightlifting",
]);

const CATEGORY_MAP: Record<string, string> = {
  strength: "resistance",
  stretching: "mobility",
  plyometrics: "plyometric",
  powerlifting: "resistance",
  cardio: "cardio",
  "olympic weightlifting": "olympic",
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

const MUSCLE_MAP: Record<string, string> = {
  quadriceps: "quads",
  shoulders: "shoulders",
  abdominals: "core",
  chest: "chest",
  hamstrings: "hamstrings",
  triceps: "triceps",
  biceps: "biceps",
  lats: "back",
  "middle back": "back",
  "lower back": "back",
  traps: "back",
  calves: "calves",
  forearms: "forearms",
  glutes: "glutes",
  adductors: "adductors",
  neck: "neck",
  abductors: "glutes",
};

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
function mapMuscleGroup(primary: string[]): string {
  if (primary.length >= 3) return "full_body";
  const first = primary[0];
  if (!first) return "full_body";
  return MUSCLE_MAP[first.toLowerCase()] ?? "full_body";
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
  const dataset = JSON.parse(readFileSync(DATASET_PATH, "utf8")) as DatasetExercise[];
  const db = createAdminClient();

  // Paged past PostgREST's 1000-row default cap — this table has 1636 rows
  // after the first import run, so an unpaginated select here silently
  // truncates and makes every already-imported row look "missing" again.
  const existing = await fetchAll<{ id: string; name: string; sourceId: string | null }>(
    db,
    "LibraryExercise",
    "id, name, sourceId",
  );
  const existingSourceIds = new Set(existing.map((r) => r.sourceId).filter(Boolean) as string[]);
  const existingNames = new Set(existing.map((r) => r.name));

  const candidates = dataset.filter((d) => APPROVED_CATEGORIES.has(d.category) && !existingSourceIds.has(d.id));

  const collisions = candidates.filter((d) => existingNames.has(d.name));
  const toImport = candidates.filter((d) => !existingNames.has(d.name));

  const byCategory = new Map<string, number>();
  for (const d of toImport) byCategory.set(d.category, (byCategory.get(d.category) ?? 0) + 1);

  const statements = toImport.map((d) => {
    const category = CATEGORY_MAP[d.category];
    const equipment = d.equipment ? (EQUIPMENT_MAP[d.equipment.toLowerCase()] ?? null) : null;
    const muscleGroup = mapMuscleGroup(d.primaryMuscles ?? []);
    const instructions = formatInstructions(d.instructions ?? []);
    return (
      `INSERT INTO "LibraryExercise" ("name", "category", "muscleGroup", "equipment", "instructions", "source", "sourceId", "force", "level", "mechanic", "primaryMuscles", "secondaryMuscles", "images") VALUES (\n` +
      `  ${sqlString(d.name)}, ${sqlString(category)}, ${sqlString(muscleGroup)}, ${sqlString(equipment)}, ${sqlString(instructions)},\n` +
      `  'github', ${sqlString(d.id)}, ${sqlString(d.force)}, ${sqlString(d.level)}, ${sqlString(d.mechanic)},\n` +
      `  ${sqlStringArray(d.primaryMuscles ?? [])}, ${sqlStringArray(d.secondaryMuscles ?? [])}, ${sqlStringArray(d.images ?? [])}\n` +
      `);`
    );
  });

  const sqlFile =
    `-- Exercise overhaul Step 1 Part C item 12: import.\n` +
    `-- GENERATED by scripts/apply-step1-import.ts (${toImport.length} new rows from\n` +
    `-- data/free-exercise-db/exercises.json, approved categories only).\n` +
    `-- Do not hand-edit — re-run the generator.\n` +
    `--   npx prisma db execute --file ${SQL_PATH}\n\n` +
    `BEGIN;\n\n${statements.join("\n\n")}\n\nCOMMIT;\n`;
  writeFileSync(SQL_PATH, sqlFile);

  console.log(`${EXECUTE ? "EXECUTING" : "DRY RUN"} — ${toImport.length} new rows to import`);
  console.log("=".repeat(78));
  console.log("By category:");
  for (const [cat, n] of byCategory) console.log(`  ${cat.padEnd(24)}: ${n} -> ${CATEGORY_MAP[cat]}`);
  console.log("");
  if (collisions.length > 0) {
    console.log(`UNEXPECTED name collisions, skipped (${collisions.length}) — investigate before running:`);
    for (const c of collisions) console.log(`  [${c.id}] "${c.name}"`);
    console.log("");
  } else {
    console.log("No name collisions — item 11's archive renames did their job.");
  }
  console.log(`Generated SQL written to ${SQL_PATH} (1 transaction, ${statements.length} inserts).`);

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
  console.error("[apply-step1-import] failed:", e);
  process.exit(1);
});

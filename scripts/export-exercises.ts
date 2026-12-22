/**
 * Export an exercise table to CSV, for a before/after diff around the
 * exercise-overhaul (docs/exercise-overhaul.md, Step 0 item 8).
 *
 * "The exercises table" is ambiguous in this schema, so this covers both
 * readings rather than picking one silently:
 *   - LibraryExercise — the catalogue (one row per distinct movement).
 *   - Exercise — a per-session prescribed slot that POINTS AT one via
 *     libraryExerciseId (see scripts/verify-history.ts).
 *
 * Every row gets an extra history_count column: the total number of rows,
 * across all tables, that reference it —
 *   - LibraryExercise: Exercise rows pointing at it (direct), PLUS SetLog
 *     rows under those Exercise rows (transitive) — "referenced ... across
 *     all tables" per Step 0 item 8, not just the one table that FKs to it
 *     directly.
 *   - Exercise: SetLog rows pointing at it directly.
 *
 * Read-only. Writes nothing to the database.
 *
 * Usage:
 *   npx tsx scripts/export-exercises.ts <output.csv> [LibraryExercise|Exercise]
 *   (defaults to LibraryExercise if the table name is omitted)
 *
 * Requires a working SUPABASE_SERVICE_ROLE_KEY in the environment (same
 * admin client every API route uses).
 */

import { writeFileSync } from "node:fs";
import { createAdminClient } from "@/lib/supabase/admin";

const outPath = process.argv[2];
const table = process.argv[3] ?? "LibraryExercise";

if (!outPath) {
  console.error("Usage: npx tsx scripts/export-exercises.ts <output.csv> [LibraryExercise|Exercise]");
  process.exit(1);
}

const TABLE_COLUMNS: Record<string, string[]> = {
  LibraryExercise: ["id", "name", "category", "muscleGroup", "equipment", "instructions", "videoUrl", "isActive", "createdAt"],
  // sectionId/order/ephemeral/notes omitted: layout/bookkeeping fields, not
  // "what the exercise is" — verify-history.ts already covers row counts.
  Exercise: [
    "id", "sessionId", "name", "libraryExerciseId", "role", "sets", "warmupSets", "reps",
    "durationSeconds", "distanceMeters", "perSide", "loadTarget", "restSeconds", "supersetGroup",
  ],
};

const COLUMNS = TABLE_COLUMNS[table];
if (!COLUMNS) {
  console.error(`Unknown table "${table}" — expected one of: ${Object.keys(TABLE_COLUMNS).join(", ")}`);
  process.exit(1);
}

/** CSV-escape one field: quote it, doubling any embedded quotes, whenever it
 *  contains a comma, quote or newline — both exercise names and the free-text
 *  `instructions` field can contain any of the three. */
function csvField(value: unknown): string {
  if (value === null || value === undefined) return "";
  const s = String(value);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

async function fetchAll(db: ReturnType<typeof createAdminClient>, from_: string, columns: string) {
  const rows: Record<string, unknown>[] = [];
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await db
      .from(from_)
      .select(columns)
      .order("id", { ascending: true })
      .range(from, from + pageSize - 1);
    if (error) throw new Error(`${from_}: ${error.message}`);
    const page = (data ?? []) as unknown as Record<string, unknown>[];
    rows.push(...page);
    if (page.length < pageSize) break;
  }
  return rows;
}

function tally(rows: Record<string, unknown>[], key: string): Map<string, number> {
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
  const rows = await fetchAll(db, table, COLUMNS.join(", "));

  const exercises = await fetchAll(db, "Exercise", "id, libraryExerciseId");
  const setLogs = await fetchAll(db, "SetLog", "id, exerciseId");
  const exerciseCountByLibraryId = tally(exercises, "libraryExerciseId");
  const setLogCountByExerciseId = tally(setLogs, "exerciseId");

  let historyCountFor: (row: Record<string, unknown>) => number;
  if (table === "LibraryExercise") {
    const exercisesByLibraryId = new Map<string, Record<string, unknown>[]>();
    for (const e of exercises) {
      const libId = e.libraryExerciseId == null ? null : String(e.libraryExerciseId);
      if (libId == null) continue;
      const list = exercisesByLibraryId.get(libId) ?? [];
      list.push(e);
      exercisesByLibraryId.set(libId, list);
    }
    historyCountFor = (row) => {
      const direct = exerciseCountByLibraryId.get(String(row.id)) ?? 0;
      const underIt = exercisesByLibraryId.get(String(row.id)) ?? [];
      const transitive = underIt.reduce((sum, e) => sum + (setLogCountByExerciseId.get(String(e.id)) ?? 0), 0);
      return direct + transitive;
    };
  } else {
    historyCountFor = (row) => setLogCountByExerciseId.get(String(row.id)) ?? 0;
  }

  const header = [...COLUMNS, "history_count"];
  const lines = [header.join(",")];
  for (const row of rows) {
    lines.push([...COLUMNS.map((c) => csvField(row[c])), String(historyCountFor(row))].join(","));
  }

  writeFileSync(outPath, lines.join("\n") + "\n");
  console.log(`Wrote ${rows.length} ${table} rows (with history_count) to ${outPath}`);
}

main().catch((e) => {
  console.error("[export-exercises] failed:", e);
  process.exit(1);
});

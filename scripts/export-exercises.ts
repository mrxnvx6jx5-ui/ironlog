/**
 * Export an exercise table to CSV, for a before/after diff around the
 * exercise-overhaul.
 *
 * "The exercises table" is ambiguous in this schema, so this covers both
 * readings rather than picking one silently:
 *   - LibraryExercise — the catalogue (one row per distinct movement).
 *   - Exercise — a per-session prescribed slot that POINTS AT one via
 *     libraryExerciseId (see scripts/verify-history.ts).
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

async function main() {
  const db = createAdminClient();
  const rows: Record<string, unknown>[] = [];
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await db
      .from(table)
      .select(COLUMNS.join(", "))
      .order("id", { ascending: true })
      .range(from, from + pageSize - 1);
    if (error) throw new Error(`${table}: ${error.message}`);
    const page = (data ?? []) as unknown as Record<string, unknown>[];
    rows.push(...page);
    if (page.length < pageSize) break;
  }

  const lines = [COLUMNS.join(",")];
  for (const row of rows) lines.push(COLUMNS.map((c) => csvField(row[c])).join(","));

  writeFileSync(outPath, lines.join("\n") + "\n");
  console.log(`Wrote ${rows.length} ${table} rows to ${outPath}`);
}

main().catch((e) => {
  console.error("[export-exercises] failed:", e);
  process.exit(1);
});

/**
 * Step 0 safety baseline for the exercise-overhaul (docs/exercise-overhaul.md,
 * Step 0 item 7): a full, row-level snapshot of every history row that
 * references an exercise, for a later run to be diffed against.
 *
 * One row per (table_name, row_id) in the output, giving:
 *   table_name, row_id, exercise_id, exercise_name
 *
 * - exercise_id is the id that row points at (Exercise.libraryExerciseId for
 *   Exercise rows; SetLog.exerciseId for SetLog rows) when there is a formal
 *   id to report.
 * - exercise_name is filled in ONLY for the one table with a pure name-based
 *   reference and no id at all (MalvernFcSession.sections) — see
 *   scripts/verify-history.ts's name-based orphan check. For every other
 *   table it's left blank; Exercise.name is a denormalised DISPLAY copy, not
 *   a separate reference, and is already covered by verify-history.ts.
 *
 * Read-only. Writes nothing to the database — only to the given output path.
 *
 * This file likely contains real logged workout history (whatever Exercise/
 * SetLog rows currently exist), so the caller is responsible for keeping it
 * out of git if that's true for this database — see .gitignore.
 *
 * Usage:
 *   npx tsx scripts/export-history-snapshot.ts docs/history-snapshot.csv
 *
 * Requires a working SUPABASE_SERVICE_ROLE_KEY in the environment.
 */

import { writeFileSync } from "node:fs";
import { createAdminClient } from "@/lib/supabase/admin";

type Row = Record<string, unknown>;
type Db = ReturnType<typeof createAdminClient>;

const PAGE_SIZE = 1000;
const outPath = process.argv[2];

if (!outPath) {
  console.error("Usage: npx tsx scripts/export-history-snapshot.ts <output.csv>");
  process.exit(1);
}

async function fetchAll(db: Db, table: string, columns: string): Promise<Row[]> {
  const out: Row[] = [];
  let from = 0;
  for (;;) {
    const { data, error } = await db
      .from(table)
      .select(columns)
      .order("id", { ascending: true })
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(`${table}.select(${columns}): ${error.message}`);
    const page = (data ?? []) as unknown as Row[];
    out.push(...page);
    if (page.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }
  return out;
}

function csvField(value: unknown): string {
  if (value === null || value === undefined) return "";
  const s = String(value);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

async function main() {
  const db = createAdminClient();
  const lines: string[] = ["table_name,row_id,exercise_id,exercise_name"];

  const exercises = await fetchAll(db, "Exercise", "id, libraryExerciseId");
  for (const e of exercises) {
    lines.push(["Exercise", csvField(e.id), csvField(e.libraryExerciseId ?? ""), ""].join(","));
  }

  const setLogs = await fetchAll(db, "SetLog", "id, exerciseId");
  for (const s of setLogs) {
    lines.push(["SetLog", csvField(s.id), csvField(s.exerciseId), ""].join(","));
  }

  const malvernSections = await fetchAll(db, "MalvernFcSession", "id, sections");
  for (const row of malvernSections) {
    const sections = (row.sections ?? []) as Array<{ exercises: Array<{ name: string }> }>;
    for (const sec of sections) {
      for (const ex of sec.exercises ?? []) {
        lines.push(["MalvernFcSession", csvField(row.id), "", csvField(ex.name)].join(","));
      }
    }
  }

  writeFileSync(outPath, lines.join("\n") + "\n");
  console.log(`Wrote ${lines.length - 1} history rows to ${outPath}`);
  console.log("  Exercise          :", exercises.length);
  console.log("  SetLog            :", setLogs.length);
  console.log(
    "  MalvernFcSession  :",
    malvernSections.reduce(
      (n, r) =>
        n +
        ((r.sections ?? []) as Array<{ exercises: unknown[] }>).reduce(
          (m, sec) => m + (sec.exercises?.length ?? 0),
          0,
        ),
      0,
    ),
  );
}

main().catch((e) => {
  console.error("[export-history-snapshot] failed:", e);
  process.exit(1);
});

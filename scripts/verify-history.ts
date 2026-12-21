/**
 * Step 0 safety baseline for the exercise-overhaul.
 *
 * A read-only snapshot of every table that formally references an exercise
 * row (by a real foreign key, enforced by Postgres), so a second run later —
 * after whatever the overhaul does — can be diffed against this one to prove
 * nothing in anyone's logged history moved, merged or vanished that
 * shouldn't have. Makes no writes of any kind: every query below is a SELECT.
 *
 * Two separate "exercise_id" domains exist in this schema, and this script
 * reports both rather than picking one:
 *   - LibraryExercise.id — the closed-vocabulary catalogue entry.
 *     Referenced by Exercise.libraryExerciseId (nullable FK).
 *   - Exercise.id — one prescribed slot in a specific session.
 *     Referenced by SetLog.exerciseId (required FK).
 *
 * Tables that mention exercises informally (free text or embedded in a JSON
 * blob, not a formal id a database constraint can check) are reported as a
 * total row count only — see docs/baseline-history.txt's own header for the
 * full inventory and why a per-id breakdown isn't meaningful for them.
 *
 * The checksum at the end is computed ONLY from ids, counts and orphan
 * status — never from a name or any other label. A deliberate rename during
 * the overhaul must NOT change this hash; only a change in WHICH rows exist
 * or WHICH id they point at should.
 *
 * Usage:
 *   npx tsx scripts/verify-history.ts > docs/baseline-history.txt
 *
 * Requires a working SUPABASE_SERVICE_ROLE_KEY in the environment — this
 * uses the same service-role admin client every API route uses, so RLS does
 * not apply and this script sees every user's rows, not just one.
 */

import { createHash } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";

type Row = Record<string, unknown>;
type Db = ReturnType<typeof createAdminClient>;

const PAGE_SIZE = 1000; // PostgREST's own default cap per request

/** Every row of `columns` from `table`, paged past PostgREST's 1000-row cap. */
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

/** Total row count of a table — a HEAD request, no rows actually sent. */
async function countRows(db: Db, table: string): Promise<number> {
  const { count, error } = await db.from(table).select("*", { count: "exact", head: true });
  if (error) throw new Error(`${table} count: ${error.message}`);
  return count ?? 0;
}

function tally(rows: Row[], key: string): Map<string, number> {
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
  const lines: string[] = [];
  const print = (s = "") => lines.push(s);

  print(`IronLog exercise-overhaul baseline — ${new Date().toISOString()}`);
  print("Read-only. No rows were written to produce this report.");
  print("=".repeat(78));

  // ---- Fetch everything up front -----------------------------------------
  const libraryExercises = await fetchAll(db, "LibraryExercise", "id, name, isActive");
  const exercises = await fetchAll(db, "Exercise", "id, libraryExerciseId, sessionId, name");
  const setLogs = await fetchAll(db, "SetLog", "id, exerciseId, workoutLogId");

  const libraryIds = new Set(libraryExercises.map((r) => String(r.id)));
  const exerciseIds = new Set(exercises.map((r) => String(r.id)));

  const exerciseCountByLibraryId = tally(exercises, "libraryExerciseId");
  const setLogCountByExerciseId = tally(setLogs, "exerciseId");

  // ---- Orphan check -------------------------------------------------------
  // Both FKs are enforced by Postgres (SetLog.exerciseId is NOT NULL + FK;
  // Exercise.libraryExerciseId is nullable but FK'd when set), so this
  // should always come back empty. Checked anyway — a baseline is exactly
  // the place to confirm an assumption rather than trust it.
  const orphanExercises = exercises.filter(
    (e) => e.libraryExerciseId != null && !libraryIds.has(String(e.libraryExerciseId)),
  );
  const orphanSetLogs = setLogs.filter((s) => !exerciseIds.has(String(s.exerciseId)));

  // ---- Tables that mention exercises informally (no formal id) -----------
  // Total row count only — grouping by "exercise_id" makes no sense for a
  // free-text or JSON-embedded reference; see the file header.
  const informalTables = [
    "UserPreferences", // preferredExercises / avoidedExercises: free prose
    "GenerationLog", // rawResponse / promptContext: libraryExerciseId embedded in JSON text
    "SessionProgress", // state: Json, keyed by exerciseId informally
    "MalvernFcSession", // sections: Json, exercises referenced by NAME only
    "MalvernFcRule", // config: Json, station assignments matched by NAME against MalvernFcSession
  ];
  const informalCounts: Record<string, number> = {};
  for (const t of informalTables) informalCounts[t] = await countRows(db, t);

  // ===========================================================================
  print("");
  print("1. TOTAL EXERCISE COUNTS");
  print("-".repeat(78));
  print(`LibraryExercise (the catalogue)         : ${libraryExercises.length}`);
  print(`  of which active                       : ${libraryExercises.filter((r) => r.isActive).length}`);
  print(`Exercise (prescribed slots in a session) : ${exercises.length}`);
  print(`  of which linked to a LibraryExercise   : ${exercises.filter((e) => e.libraryExerciseId != null).length}`);
  print(`  of which legacy (no library link)      : ${exercises.filter((e) => e.libraryExerciseId == null).length}`);
  print(`SetLog (logged sets)                     : ${setLogs.length}`);

  print("");
  print("2. REFERENCING TABLE ROW COUNTS");
  print("-".repeat(78));
  print("Formal FK (enforced by Postgres):");
  print(`  Exercise            : ${exercises.length} rows, libraryExerciseId -> LibraryExercise.id`);
  print(`  SetLog              : ${setLogs.length} rows, exerciseId -> Exercise.id`);
  print("Informal reference (free text or JSON; no FK, not enforced):");
  for (const t of informalTables) print(`  ${t.padEnd(20)}: ${informalCounts[t]} rows`);

  print("");
  print("3. EXERCISE ROWS PER LibraryExercise.id (" + libraryExercises.length + " catalogue entries)");
  print("-".repeat(78));
  print("id\tname\tisActive\texerciseRowCount");
  for (const le of libraryExercises) {
    const id = String(le.id);
    print(`${id}\t${le.name}\t${le.isActive}\t${exerciseCountByLibraryId.get(id) ?? 0}`);
  }

  print("");
  print("4. SetLog ROWS PER Exercise.id (" + exercises.length + " exercise rows)");
  print("-".repeat(78));
  print("id\tname\tlibraryExerciseId\tsetLogCount");
  for (const ex of exercises) {
    const id = String(ex.id);
    print(`${id}\t${ex.name}\t${ex.libraryExerciseId ?? "(none)"}\t${setLogCountByExerciseId.get(id) ?? 0}`);
  }

  print("");
  print("5. ORPHAN CHECK");
  print("-".repeat(78));
  print(`Exercise rows whose libraryExerciseId points at nothing : ${orphanExercises.length}`);
  for (const e of orphanExercises) print(`  Exercise ${e.id} -> missing LibraryExercise ${e.libraryExerciseId}`);
  print(`SetLog rows whose exerciseId points at nothing           : ${orphanSetLogs.length}`);
  for (const s of orphanSetLogs) print(`  SetLog ${s.id} -> missing Exercise ${s.exerciseId}`);
  if (orphanExercises.length === 0 && orphanSetLogs.length === 0) {
    print("  None found — both foreign keys are intact.");
  }

  // ---- Checksum -------------------------------------------------------------
  // Deliberately built from ids, counts and orphan status ONLY — never a
  // name or any other label, so a deliberate rename during the overhaul
  // does not, by itself, change this hash. Sorted explicitly rather than
  // trusting fetch order, so the hash is reproducible regardless of how
  // Postgres happened to return rows.
  const canonical = {
    libraryExerciseTotal: libraryExercises.length,
    exerciseTotal: exercises.length,
    setLogTotal: setLogs.length,
    informalCounts: Object.fromEntries(Object.entries(informalCounts).sort(([a], [b]) => a.localeCompare(b))),
    exerciseCountByLibraryId: Array.from(exerciseCountByLibraryId.entries()).sort(([a], [b]) => a.localeCompare(b)),
    setLogCountByExerciseId: Array.from(setLogCountByExerciseId.entries()).sort(([a], [b]) => a.localeCompare(b)),
    // Every LibraryExercise/Exercise id that exists, sorted — catches a row
    // being added or deleted even where every COUNT above stayed the same.
    libraryExerciseIds: Array.from(libraryIds).sort(),
    exerciseIds: Array.from(exerciseIds).sort(),
    orphanExerciseIds: orphanExercises.map((e) => String(e.id)).sort(),
    orphanSetLogIds: orphanSetLogs.map((s) => String(s.id)).sort(),
  };
  const checksum = createHash("sha256").update(JSON.stringify(canonical)).digest("hex");

  print("");
  print("6. CHECKSUM");
  print("-".repeat(78));
  print("SHA-256 over ids/counts/orphan-status only (never a name or label —");
  print("a deliberate rename during the overhaul must not change this hash):");
  print(checksum);

  console.log(lines.join("\n"));
}

main().catch((e) => {
  console.error("[verify-history] failed:", e);
  process.exit(1);
});

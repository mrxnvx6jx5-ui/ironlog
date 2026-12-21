/**
 * Step 0 safety baseline for the exercise-overhaul (docs/exercise-overhaul.md,
 * ground rule 7: run this before and after any database change and compare
 * against docs/history-snapshot.csv; any unexpected difference means stop,
 * roll back, and tell the user).
 *
 * A read-only snapshot of every table that references an exercise row —
 * whether by a real foreign key enforced by Postgres, an id embedded in a
 * JSON blob, or a free-text name with no id at all — so a later run can be
 * diffed against this one to prove nothing in anyone's logged history moved,
 * merged or vanished that shouldn't have. Makes no writes of any kind: every
 * query below is a SELECT (the one exception is the small, non-personal
 * counts snapshot this script writes to docs/history-counts.json on each
 * baseline run, purely so a later --merge-map run has a "before" to compare
 * against — see that section below).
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
 * total row count, plus a name-based orphan check where the reference is a
 * bare name with no id at all (MalvernFcSession.sections) — see docs/
 * baseline-history.txt's own header for the full inventory.
 *
 * The checksum at the end is computed ONLY from ids, counts and orphan
 * status — never from a name or any other label. A deliberate rename during
 * the overhaul must NOT change this hash; only a change in WHICH rows exist
 * or WHICH id they point at should.
 *
 * Usage:
 *   npx tsx scripts/verify-history.ts > docs/baseline-history.txt
 *   npx tsx scripts/verify-history.ts --merge-map path/to/map.csv > docs/after.txt
 *
 * --merge-map <file>: CSV with header "old_exercise_id,new_exercise_id", one
 * row per LibraryExercise merge (Step 1 Part C). For every new_exercise_id
 * that appears as a target, verifies the CURRENT Exercise-row count for it
 * equals the sum, from docs/history-counts.json (written by the most recent
 * baseline run), of the pre-merge counts for every id that maps to it
 * (including its own pre-merge count, since the survivor keeps its own
 * original rows). Requires docs/history-counts.json to exist from a prior
 * baseline run — that's the "before" this mode compares against.
 *
 * Requires a working SUPABASE_SERVICE_ROLE_KEY in the environment — this
 * uses the same service-role admin client every API route uses, so RLS does
 * not apply and this script sees every user's rows, not just one.
 */

import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createAdminClient } from "@/lib/supabase/admin";

type Row = Record<string, unknown>;
type Db = ReturnType<typeof createAdminClient>;

const PAGE_SIZE = 1000; // PostgREST's own default cap per request
const COUNTS_SNAPSHOT_PATH = "docs/history-counts.json";

const mergeMapIdx = process.argv.indexOf("--merge-map");
const mergeMapPath = mergeMapIdx !== -1 ? process.argv[mergeMapIdx + 1] : undefined;
if (mergeMapIdx !== -1 && !mergeMapPath) {
  console.error("--merge-map requires a file path");
  process.exit(1);
}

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

/** Parses "old_exercise_id,new_exercise_id" CSV rows (header optional — a
 *  header line is detected and skipped by checking it doesn't look like two
 *  UUIDs, since this is the only line that's allowed not to be one). */
function parseMergeMap(path: string): Array<{ oldId: string; newId: string }> {
  const text = readFileSync(path, "utf8");
  const uuidLike = /^[0-9a-f-]{8,}$/i;
  const pairs: Array<{ oldId: string; newId: string }> = [];
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const [oldId, newId] = trimmed.split(",").map((s) => s.trim());
    if (!oldId || !newId) continue;
    if (!uuidLike.test(oldId) || !uuidLike.test(newId)) continue; // header row
    pairs.push({ oldId, newId });
  }
  return pairs;
}

async function main() {
  const db = createAdminClient();
  const lines: string[] = [];
  const print = (s = "") => lines.push(s);

  print(`IronLog exercise-overhaul baseline — ${new Date().toISOString()}`);
  print("Read-only. No history rows were written to produce this report.");
  print("=".repeat(78));

  // ---- Fetch everything up front -----------------------------------------
  const libraryExercises = await fetchAll(db, "LibraryExercise", "id, name, isActive");
  const exercises = await fetchAll(db, "Exercise", "id, libraryExerciseId, sessionId, name");
  const setLogs = await fetchAll(db, "SetLog", "id, exerciseId, workoutLogId");
  const malvernSections = await fetchAll(db, "MalvernFcSession", "id, sections");

  const libraryIds = new Set(libraryExercises.map((r) => String(r.id)));
  const libraryNames = new Set(libraryExercises.map((r) => String(r.name)));
  const exerciseIds = new Set(exercises.map((r) => String(r.id)));

  const exerciseCountByLibraryId = tally(exercises, "libraryExerciseId");
  const setLogCountByExerciseId = tally(setLogs, "exerciseId");

  // ---- Orphan check: ID-based ---------------------------------------------
  // Both FKs are enforced by Postgres (SetLog.exerciseId is NOT NULL + FK;
  // Exercise.libraryExerciseId is nullable but FK'd when set), so this
  // should always come back empty. Checked anyway — a baseline is exactly
  // the place to confirm an assumption rather than trust it.
  const orphanExercises = exercises.filter(
    (e) => e.libraryExerciseId != null && !libraryIds.has(String(e.libraryExerciseId)),
  );
  const orphanSetLogs = setLogs.filter((s) => !exerciseIds.has(String(s.exerciseId)));

  // ---- Orphan check: NAME-based --------------------------------------------
  // MalvernFcSession.sections is the one place an exercise is referenced by a
  // bare name with no id at all (see docs/exercise-overhaul.md Step 0 item 2).
  // A name here that doesn't exactly match any LibraryExercise.name is either
  // a typo or a name the library has since moved away from under it.
  type MalvernNameRef = { sessionId: string; sectionName: string; exerciseName: string };
  const malvernNameRefs: MalvernNameRef[] = [];
  for (const row of malvernSections) {
    const sections = (row.sections ?? []) as Array<{ name: string; exercises: Array<{ name: string }> }>;
    for (const sec of sections) {
      for (const ex of sec.exercises ?? []) {
        malvernNameRefs.push({ sessionId: String(row.id), sectionName: sec.name, exerciseName: ex.name });
      }
    }
  }
  const malvernOrphanNames = malvernNameRefs.filter((r) => !libraryNames.has(r.exerciseName));

  // ---- Tables that mention exercises informally (no formal id) -----------
  // Total row count only — grouping by "exercise_id" makes no sense for a
  // free-text or JSON-embedded reference; see the file header.
  const informalTables = [
    "UserPreferences", // preferredExercises / avoidedExercises: free prose
    "GenerationLog", // rawResponse / promptContext: libraryExerciseId embedded in JSON text
    "SessionProgress", // state: Json, keyed by exerciseId informally (incl. swaps)
    "MalvernFcSession", // sections: Json, exercises referenced by NAME only — see above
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
  print("Informal reference (id or name embedded in free text/JSON; no FK, not enforced):");
  for (const t of informalTables) print(`  ${t.padEnd(20)}: ${informalCounts[t]} rows`);
  print(`  of which MalvernFcSession exercise-name references : ${malvernNameRefs.length}`);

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
  print("5. ORPHAN CHECK — ID-based");
  print("-".repeat(78));
  print(`Exercise rows whose libraryExerciseId points at nothing : ${orphanExercises.length}`);
  for (const e of orphanExercises) print(`  Exercise ${e.id} -> missing LibraryExercise ${e.libraryExerciseId}`);
  print(`SetLog rows whose exerciseId points at nothing           : ${orphanSetLogs.length}`);
  for (const s of orphanSetLogs) print(`  SetLog ${s.id} -> missing Exercise ${s.exerciseId}`);
  if (orphanExercises.length === 0 && orphanSetLogs.length === 0) {
    print("  None found — both foreign keys are intact.");
  }

  print("");
  print("6. ORPHAN CHECK — name-based (MalvernFcSession.sections[].exercises[].name)");
  print("-".repeat(78));
  print(`Name references that don't match any LibraryExercise.name : ${malvernOrphanNames.length}`);
  for (const r of malvernOrphanNames) {
    print(`  MalvernFcSession ${r.sessionId}, section "${r.sectionName}" -> unmatched name "${r.exerciseName}"`);
  }
  if (malvernOrphanNames.length === 0) {
    print("  None found — every name used there currently matches a LibraryExercise.name.");
  }
  print("  Note: this is a point-in-time match against CURRENT names. It does not");
  print("  mean these references are safe from a rename — see ground rule 2 and");
  print("  Step 0 item 2: renaming a LibraryExercise row will silently break this");
  print("  check against rows written before the rename, because this table has");
  print("  no id to fall back on.");

  print("");
  print("7. ARCHIVED CHECK");
  print("-".repeat(78));
  print("SKIPPED — LibraryExercise has no is_archived or legacy column yet");
  print("(only isActive exists today). Per Step 0 item 5's own instruction:");
  print('"once those columns exist; skip if not." Re-run after the Step 1');
  print("migration adds them.");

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
    malvernOrphanNameCount: malvernOrphanNames.length,
  };
  const checksum = createHash("sha256").update(JSON.stringify(canonical)).digest("hex");

  print("");
  print("8. CHECKSUM");
  print("-".repeat(78));
  print("SHA-256 over ids/counts/orphan-status only (never a name or label —");
  print("a deliberate rename during the overhaul must not change this hash):");
  print(checksum);

  // ---- --merge-map verification ---------------------------------------------
  if (mergeMapPath) {
    print("");
    print("9. MERGE-MAP VERIFICATION");
    print("-".repeat(78));
    print(`Map file: ${mergeMapPath}`);

    if (!existsSync(COUNTS_SNAPSHOT_PATH)) {
      print(`FAILED — ${COUNTS_SNAPSHOT_PATH} not found. Run verify-history once without`);
      print("--merge-map first (that run writes the 'before' counts this mode needs).");
      console.log(lines.join("\n"));
      process.exit(1);
    }

    const before = JSON.parse(readFileSync(COUNTS_SNAPSHOT_PATH, "utf8")) as {
      exerciseCountByLibraryId: Record<string, number>;
    };
    const pairs = parseMergeMap(mergeMapPath);
    print(`Merge rows in map: ${pairs.length}`);

    // Group by survivor (new_exercise_id). A survivor's expected post-merge
    // count = its own pre-merge count + every old id's pre-merge count.
    const bySurvivor = new Map<string, string[]>();
    for (const { oldId, newId } of pairs) {
      const list = bySurvivor.get(newId) ?? [];
      list.push(oldId);
      bySurvivor.set(newId, list);
    }

    let allOk = true;
    for (const [newId, oldIds] of bySurvivor) {
      const beforeSurvivor = before.exerciseCountByLibraryId[newId] ?? 0;
      const beforeMerged = oldIds.reduce((sum, id) => sum + (before.exerciseCountByLibraryId[id] ?? 0), 0);
      const expected = beforeSurvivor + beforeMerged;
      const actual = exerciseCountByLibraryId.get(newId) ?? 0;
      const ok = actual === expected;
      allOk &&= ok;
      print(
        `  ${ok ? "OK  " : "FAIL"} survivor ${newId}: expected ${expected} (own ${beforeSurvivor} + merged ${beforeMerged} from [${oldIds.join(", ")}]), got ${actual}`,
      );
    }
    print(allOk ? "All merges verified." : "AT LEAST ONE MERGE FAILED VERIFICATION — stop and investigate.");
    if (!allOk) {
      console.log(lines.join("\n"));
      process.exit(1);
    }
  } else {
    // Baseline run (no --merge-map): write the small, non-personal counts
    // snapshot a later --merge-map run will need as its "before". Contains
    // only ids and counts — no names, no user data — safe to commit.
    writeFileSync(
      COUNTS_SNAPSHOT_PATH,
      JSON.stringify(
        {
          generatedAt: new Date().toISOString(),
          exerciseCountByLibraryId: Object.fromEntries(exerciseCountByLibraryId),
          setLogCountByExerciseId: Object.fromEntries(setLogCountByExerciseId),
        },
        null,
        2,
      ) + "\n",
    );
  }

  console.log(lines.join("\n"));
}

main().catch((e) => {
  console.error("[verify-history] failed:", e);
  process.exit(1);
});

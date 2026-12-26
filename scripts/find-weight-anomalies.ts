/**
 * Step 1 of docs/edit-history-weights.md — a read-only scan of one athlete's
 * own logged history for loads that look wrong, using
 * src/lib/history/anomalies.ts (the same pure detector the screens will use
 * once they exist).
 *
 * Scoped to exactly one user, resolved by email, so a typo or a copy-paste
 * mistake can't pull in anyone else's training data — the WorkoutLog.userId
 * filter is applied in the database query itself, before any row is read.
 *
 * `SetLog.originalLoad` / `loadCorrectedAt` / `loadConfirmedAt` don't exist
 * yet — they're added in Step 2. Until then every set is treated as neither
 * corrected nor confirmed.
 *
 * Read-only: no writes, no file output. Prints to the terminal only, and
 * reads SetLog in pages of 1,000 rows so a large history isn't cut off.
 *
 * Usage:
 *   npx tsx scripts/find-weight-anomalies.ts <your-account-email>
 *
 * Requires NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY, read from
 * .env.local.
 */
import { config } from "dotenv";
config({ path: ".env.local" });

import { createAdminClient } from "@/lib/supabase/admin";
import { detectAnomalies, type LoggedSet } from "@/lib/history/anomalies";

const PAGE_SIZE = 1000;

type JoinedExercise = { name: string } | { name: string }[] | null;
type JoinedWorkoutLog = { date: string } | { date: string }[] | null;

type SetLogRow = {
  id: string;
  workoutLogId: string;
  setNumber: number;
  reps: number;
  load: number;
  warmup: boolean | null;
  durationSeconds: number | null;
  distanceMeters: number | null;
  side: string | null;
  exercise: JoinedExercise;
  workoutLog: JoinedWorkoutLog;
};

function firstOf<T>(x: T | T[] | null): T | null {
  return Array.isArray(x) ? (x[0] ?? null) : x;
}

async function resolveUserId(db: ReturnType<typeof createAdminClient>, email: string): Promise<string> {
  const { data: users, error } = await db.from("User").select("id, email").ilike("email", email);
  if (error) throw new Error(`User lookup failed: ${error.message}`);
  if (!users || users.length === 0) {
    throw new Error(`No user found with email "${email}".`);
  }
  if (users.length > 1) {
    throw new Error(`More than one user matches "${email}" — refusing to guess which one is you.`);
  }
  return users[0].id as string;
}

async function fetchOwnSets(db: ReturnType<typeof createAdminClient>, userId: string): Promise<LoggedSet[]> {
  const sets: LoggedSet[] = [];
  let from = 0;
  for (;;) {
    const { data, error } = await db
      .from("SetLog")
      .select(
        `id, workoutLogId, setNumber, reps, load, warmup, durationSeconds, distanceMeters, side,
         exercise:Exercise(name),
         workoutLog:WorkoutLog!inner(date, userId)`,
      )
      .eq("workoutLog.userId", userId)
      .order("id", { ascending: true })
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(`SetLog page at offset ${from}: ${error.message}`);

    const page = (data ?? []) as unknown as SetLogRow[];
    for (const r of page) {
      sets.push({
        id: r.id,
        workoutId: r.workoutLogId,
        date: firstOf(r.workoutLog)?.date ?? "",
        exerciseName: firstOf(r.exercise)?.name ?? "",
        setNumber: r.setNumber,
        reps: r.reps,
        load: r.load,
        warmup: r.warmup ?? false,
        durationSeconds: r.durationSeconds,
        distanceMeters: r.distanceMeters,
        side: r.side === "L" || r.side === "R" ? r.side : null,
        correctedAt: null,
        confirmedAt: null,
      });
    }

    if (page.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }
  return sets;
}

async function main() {
  const email = process.argv[2];
  if (!email) {
    console.error("Usage: npx tsx scripts/find-weight-anomalies.ts <your-account-email>");
    process.exit(1);
  }

  const db = createAdminClient();
  const userId = await resolveUserId(db, email);
  console.log(`Scanning history for ${email} (user ${userId}) only.\n`);

  const sets = await fetchOwnSets(db, userId);
  console.log(`Loaded ${sets.length} logged sets.\n`);

  const flags = detectAnomalies(sets);
  if (flags.length === 0) {
    console.log("No flagged sets.");
    return;
  }

  console.log(
    `${flags.length} flagged set${flags.length === 1 ? "" : "s"}. "baseline" is the estimated 1RM for ` +
      `rep-based exercises, or the raw load for timed/distance exercises.\n`,
  );
  for (const f of flags) {
    const date = f.date.slice(0, 10);
    const suggestion = f.suggestion ? `${f.suggestion.load} (${f.suggestion.reason})` : "none";
    console.log(
      `${f.exerciseName} | ${date} | reps ${f.reps} | load ${f.load} | baseline ${f.baseline} | ` +
        `rule ${f.rule} (${f.direction}) | suggestion ${suggestion}`,
    );
  }
}

main().catch((e) => {
  console.error("[find-weight-anomalies] failed:", e instanceof Error ? e.message : e);
  process.exit(1);
});

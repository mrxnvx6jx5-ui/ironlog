import { authed } from "@/lib/api-auth";
import { NextResponse } from "next/server";
import { z } from "zod";
import { repRange } from "@/lib/history/import/group";

/**
 * Commit a parsed workout-history import.
 *
 * The client (see /history/import) parses the sheet, fuzzy-matches exercise
 * names against the library, and has the athlete confirm the mapping. This
 * endpoint writes the confirmed result: one freestyle Session per calendar
 * date, carrying the Exercise rows, a back-dated WorkoutLog, and its SetLogs.
 *
 * Loads arrive already converted to kg (see lib/history/import/group).
 * Exercise identity is re-validated against the ACTIVE library here — the
 * client's ids are never trusted (closed vocabulary, PR #27).
 */

const setSchema = z.object({
  reps: z.number().int().min(1).max(1000),
  load: z.number().min(0).max(10000),
});

const exerciseSchema = z.object({
  libraryExerciseId: z.string().uuid(),
  sets: z.array(setSchema).min(1).max(100),
});

const workoutSchema = z
  .object({
    // Calendar day, YYYY-MM-DD.
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Expected YYYY-MM-DD"),
    exercises: z.array(exerciseSchema).min(1).max(60),
  })
  // Sets are attributed back to their Exercise row by library id, so a repeated
  // id within one workout would collapse the lookup and misfile its sets.
  // groupIntoWorkouts already merges duplicates; this rejects any client that doesn't.
  .refine(
    (w) => new Set(w.exercises.map((e) => e.libraryExerciseId)).size === w.exercises.length,
    { message: "Each exercise may appear at most once per workout", path: ["exercises"] },
  );

const bodySchema = z.object({
  workouts: z.array(workoutSchema).min(1).max(500),
  /**
   * By default a date that already has logged history is skipped, so a
   * re-uploaded sheet can't silently double up and corrupt PBs. Set true to
   * import onto those dates anyway.
   */
  allowExistingDates: z.boolean().default(false),
});

/** Hard ceiling across the whole request, independent of the per-workout caps. */
const MAX_TOTAL_SETS = 5000;

/**
 * Store back-dated workouts at midday UTC. The date is a calendar day, not an
 * instant; noon keeps it on the intended day for every timezone from UTC-12 to
 * UTC+12, where midnight would slip a day either side.
 */
function dayToTimestamp(date: string): string {
  return `${date}T12:00:00.000Z`;
}

function formatDate(date: string): string {
  return new Date(`${date}T12:00:00.000Z`).toLocaleDateString("en-AU", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

export async function POST(request: Request) {
  try {
    const { error: authError, userId, db: supabase } = await authed();
    if (authError) return authError;

    const parsed = bodySchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid import", issues: parsed.error.flatten() },
        { status: 422 },
      );
    }
    const { workouts, allowExistingDates } = parsed.data;

    const totalSets = workouts.reduce(
      (a, w) => a + w.exercises.reduce((b, e) => b + e.sets.length, 0),
      0,
    );
    if (totalSets > MAX_TOTAL_SETS) {
      return NextResponse.json(
        { error: `That import has ${totalSets} sets. Split it into batches of ${MAX_TOTAL_SETS} or fewer.` },
        { status: 422 },
      );
    }

    // Closed vocabulary: every exercise must resolve to an ACTIVE library row.
    const ids = Array.from(
      new Set(workouts.flatMap((w) => w.exercises.map((e) => e.libraryExerciseId))),
    );
    const { data: libRows } = await supabase
      .from("LibraryExercise")
      .select("id, name")
      .in("id", ids)
      .eq("isActive", true);
    const libName = new Map((libRows ?? []).map((r) => [r.id as string, r.name as string]));
    if (ids.some((id) => !libName.has(id))) {
      return NextResponse.json(
        { error: "One or more exercises are not in the active library." },
        { status: 422 },
      );
    }

    // Skip dates the athlete already has history on, so a second upload of the
    // same sheet is a no-op rather than a duplicate.
    const skippedDates: string[] = [];
    let toImport = workouts;
    if (!allowExistingDates) {
      const dates = workouts.map((w) => w.date).sort();
      const { data: existing } = await supabase
        .from("WorkoutLog")
        .select("date")
        .eq("userId", userId)
        .gte("date", `${dates[0]}T00:00:00.000Z`)
        .lte("date", `${dates[dates.length - 1]}T23:59:59.999Z`);

      const taken = new Set(
        (existing ?? []).map((r) => new Date(r.date as string).toISOString().slice(0, 10)),
      );
      toImport = workouts.filter((w) => {
        if (taken.has(w.date)) {
          skippedDates.push(w.date);
          return false;
        }
        return true;
      });
    }

    let importedWorkouts = 0;
    let importedSets = 0;
    const failedDates: string[] = [];

    for (const workout of toImport) {
      // Supabase JS has no multi-statement transaction, so each workout is
      // written then verified; on any failure the Session is deleted and its
      // Exercise / WorkoutLog / SetLog rows cascade away with it.
      const { data: session, error: sErr } = await supabase
        .from("Session")
        .insert({
          userId,
          isFreestyle: true,
          name: `Imported · ${formatDate(workout.date)}`,
        })
        .select("id")
        .single();

      if (sErr || !session) {
        failedDates.push(workout.date);
        continue;
      }

      try {
        const exerciseRows = workout.exercises.map((e, i) => ({
          sessionId: session.id,
          libraryExerciseId: e.libraryExerciseId,
          name: libName.get(e.libraryExerciseId)!,
          role: "accessory",
          sets: e.sets.length,
          warmupSets: 0,
          reps: repRange(e.sets),
          order: i,
        }));

        const { data: created, error: exErr } = await supabase
          .from("Exercise")
          .insert(exerciseRows)
          .select("id, libraryExerciseId");
        if (exErr || !created || created.length !== workout.exercises.length) {
          throw new Error(exErr?.message ?? "Could not create exercises");
        }

        const exerciseIdFor = new Map(
          created.map((r) => [r.libraryExerciseId as string, r.id as string]),
        );

        const { data: log, error: logErr } = await supabase
          .from("WorkoutLog")
          .insert({
            sessionId: session.id,
            userId,
            date: dayToTimestamp(workout.date),
          })
          .select("id")
          .single();
        if (logErr || !log) throw new Error(logErr?.message ?? "Could not create workout log");

        const setRows = workout.exercises.flatMap((e) =>
          e.sets.map((s, i) => ({
            workoutLogId: log.id,
            exerciseId: exerciseIdFor.get(e.libraryExerciseId)!,
            setNumber: i + 1,
            reps: s.reps,
            load: s.load,
          })),
        );

        const { error: setErr } = await supabase.from("SetLog").insert(setRows);
        if (setErr) throw new Error(setErr.message);

        importedWorkouts++;
        importedSets += setRows.length;
      } catch {
        await supabase.from("Session").delete().eq("id", session.id).eq("userId", userId);
        failedDates.push(workout.date);
      }
    }

    return NextResponse.json({
      importedWorkouts,
      importedSets,
      skippedDates,
      failedDates,
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Import failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

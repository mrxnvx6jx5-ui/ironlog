import { NextResponse } from "next/server";
import { authedRoute, badRequest, serverError } from "@/lib/api-route";
import { estimateEnergyKJ } from "@/lib/energy";
import {
  buildSessionSummary,
  completionRatio,
  type SummaryExerciseRow,
  type SummarySetRow,
} from "@/lib/workout/session-summary";

type LogRow = {
  id: string;
  userId: string;
  date: string;
  notes: string | null;
  durationSeconds: number | null;
  session: {
    id: string;
    name: string;
    program: { name: string } | null;
    exercises: SummaryExerciseRow[] | null;
  } | null;
};

/**
 * A completed session, after the fact.
 *
 * Ownership is enforced IN the query. WorkoutLog carries userId directly, so
 * unlike Session — whose ownership is two-branched and has to be checked after
 * the fetch — this can fail closed at the database. A wrong-owner id simply
 * returns no row, which answers 404 and cannot confirm the id is real.
 */
export const GET = authedRoute<{ id: string }>(async ({ userId, db, params }) => {
  const id = decodeURIComponent(params.id ?? "").trim();
  if (!id) return badRequest("A workout id is required");

  const { data, error } = await db
    .from("WorkoutLog")
    .select(
      `id, userId, date, notes, durationSeconds,
       session:Session(id, name, program:Program(name), exercises:Exercise(id, name, sets, reps, durationSeconds, loadTarget, order))`,
    )
    .eq("id", id)
    .eq("userId", userId)
    .single();

  if (error || !data) return badRequest("Workout not found", 404);

  const log = data as unknown as LogRow;

  const [{ data: setRows, error: setErr }, { data: fbRows }] = await Promise.all([
    db.from("SetLog").select("exerciseId, setNumber, reps, durationSeconds, load, rpe, warmup").eq("workoutLogId", id),
    db
      .from("TrainingFeedback")
      .select("energyLevel, sleepQuality, soreness, motivation, perceivedDifficulty, notes")
      .eq("userId", userId)
      .eq("workoutLogId", id)
      .maybeSingle(),
  ]);

  if (setErr) return serverError(setErr.message);

  const exercises = (log.session?.exercises ?? []) as SummaryExerciseRow[];
  const sets = (setRows ?? []) as SummarySetRow[];

  // Previous bests, by exercise NAME and strictly before this session — an
  // exercise row is per-session, so a per-id comparison would never fire.
  const names = Array.from(new Set(exercises.map((e) => e.name).filter(Boolean)));
  const previousBests = new Map<string, number>();
  if (names.length > 0) {
    const { data: history } = await db
      .from("SetLog")
      .select("load, exercise:Exercise!inner(name), workoutLog:WorkoutLog!inner(userId, date)")
      // A ramp set is never a personal best.
      .eq("warmup", false)
      .eq("workoutLog.userId", userId)
      .lt("workoutLog.date", log.date)
      .in("exercise.name", names);

    for (const row of (history ?? []) as unknown as Array<{
      load: number | null;
      exercise: { name: string } | null;
    }>) {
      const name = row.exercise?.name;
      const load = row.load ?? 0;
      if (!name || load <= 0) continue;
      if (load > (previousBests.get(name) ?? 0)) previousBests.set(name, load);
    }
  }

  const { data: prefs } = await db
    .from("UserPreferences")
    .select("sex, bodyweightKg")
    .eq("userId", userId)
    .maybeSingle();

  const summary = buildSessionSummary(exercises, sets, previousBests, (fbRows ?? null) as never);

  return NextResponse.json({
    id: log.id,
    sessionId: log.session?.id ?? null,
    sessionName: log.session?.name ?? "Session",
    programName: log.session?.program?.name ?? null,
    date: log.date,
    notes: log.notes,
    durationSeconds: log.durationSeconds,
    energyKJ: log.durationSeconds
      ? estimateEnergyKJ({
          sex: (prefs as { sex?: string | null } | null)?.sex ?? null,
          bodyweightKg: (prefs as { bodyweightKg?: number | null } | null)?.bodyweightKg ?? null,
          durationSeconds: log.durationSeconds,
        })
      : null,
    ...summary,
    completion: completionRatio(summary, exercises),
  });
});

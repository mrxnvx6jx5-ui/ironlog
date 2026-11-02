import { NextResponse } from "next/server";
import { authedRoute, badRequest, serverError } from "@/lib/api-route";
import { localDayKey, safeTimeZone } from "@/lib/schedule/completion";
import { progressionFromDescription, weekNumberFor, weeksForProgram } from "@/lib/programs/week-focus";
import { weeklyPlanFor } from "@/lib/programs/weekly-plan";
import { programBlockStart } from "@/lib/programs/program-summary";
import { joinedExerciseName, type JoinedExercise } from "@/lib/programs/strength-summary";
import {
  actualTopSetsByExercise,
  compareToActual,
  trackingVerdict,
  type ActualSetRow,
} from "@/lib/programs/progression-actual";

/**
 * The planned ladder (/api/programs/[id]/progression) merged with what was
 * actually logged, week by week — the question that route's own doc-comment
 * explicitly defers: "this is the plan alone". For the block-complete screen,
 * which is the one place "did training track the plan?" actually matters.
 *
 * Same lift-matching as the planned-only route (weeklyPlanFor, via its
 * heading-vs-exercise-name scoring) — a lift with no week-by-week line in
 * `progression` simply has nothing to compare and is omitted here too.
 */

type ProgramRow = {
  id: string;
  name: string;
  description: string | null;
  createdAt: string;
  weekFocus: unknown;
  sessions: Array<{ id: string; exercises: Array<{ name: string; ephemeral: boolean | null }> }> | null;
};

type SetRow = { reps: number | null; load: number | null; warmup: boolean | null; exercise: JoinedExercise };
type WorkoutRow = { id: string; date: string; sessionId: string; sets: SetRow[] | null };

export const GET = authedRoute<{ id: string }>(async ({ userId, db, request, params }) => {
  const tz = safeTimeZone(new URL(request.url).searchParams.get("tz"));

  const { data: program, error } = await db
    .from("Program")
    .select(
      `id, name, description, "createdAt", "weekFocus",
       sessions:Session(id, exercises:Exercise(name, ephemeral))`,
    )
    .eq("id", params.id)
    .eq("userId", userId)
    .maybeSingle();
  if (error) return serverError(error.message);
  if (!program) return badRequest("Program not found", 404);

  const row = program as unknown as ProgramRow;
  const sessions = row.sessions ?? [];
  const sessionIds = sessions.map((s) => s.id);

  const progression = progressionFromDescription(row.description);
  const weeks = weeksForProgram(row.weekFocus, row.description);
  const totalWeeks = weeks.length > 0 ? Math.max(...weeks.map((w) => w.week)) : null;

  const names = Array.from(
    new Set(sessions.flatMap((s) => s.exercises ?? []).filter((e) => !e.ephemeral).map((e) => e.name)),
  );
  const ladders = names
    .map((name) => ({ name, ladder: weeklyPlanFor(name, progression) }))
    .filter((e) => e.ladder.length > 0);

  // Nothing in the plan names a week-by-week lift — no point reading the
  // workout history at all.
  if (ladders.length === 0 || sessionIds.length === 0) {
    return NextResponse.json({ programId: row.id, programName: row.name, totalWeeks, exercises: [] });
  }

  const [{ data: scheduledRows, error: schedErr }, { data: workoutRows, error: workErr }] = await Promise.all([
    db.from("ScheduledSession").select("date").eq("userId", userId).in("sessionId", sessionIds),
    db
      .from("WorkoutLog")
      .select(`id, date, "sessionId", sets:SetLog(reps, load, warmup, exercise:Exercise(name))`)
      .eq("userId", userId)
      .in("sessionId", sessionIds),
  ]);
  if (schedErr) return serverError(schedErr.message);
  if (workErr) return serverError(workErr.message);

  const workouts = (workoutRows ?? []) as unknown as WorkoutRow[];
  const scheduledDates = ((scheduledRows ?? []) as Array<{ date: string }>).map((s) => s.date);
  const blockStartKey = programBlockStart(scheduledDates, workouts.map((w) => w.date), row.createdAt);

  const setRows: ActualSetRow[] = workouts.flatMap((w) => {
    const week = weekNumberFor(localDayKey(w.date, tz), blockStartKey);
    return (w.sets ?? [])
      .filter((s) => !s.warmup)
      .map((s) => ({
        week,
        exerciseName: joinedExerciseName(s.exercise) ?? "",
        load: s.load ?? 0,
        reps: s.reps ?? 0,
      }));
  });
  const actualByExercise = actualTopSetsByExercise(setRows);

  const exercises = ladders
    .map(({ name, ladder }) => {
      const mergedWeeks = compareToActual(ladder, actualByExercise.get(name));
      return { name, weeks: mergedWeeks, verdict: trackingVerdict(mergedWeeks) };
    })
    // Longest-planned lift first, same ordering as the planned-only route.
    .sort((a, b) => b.weeks.length - a.weeks.length || a.name.localeCompare(b.name));

  return NextResponse.json({ programId: row.id, programName: row.name, totalWeeks, exercises });
});

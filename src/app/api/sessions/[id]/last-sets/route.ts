import { NextResponse } from "next/server";
import { authedRoute, serverError } from "@/lib/api-route";
import { latestSetsByExercise, type SetLogRow } from "@/lib/history/last-sets";

type Row = {
  exerciseId: string;
  setNumber: number;
  reps: number;
  load: number;
  workoutLogId: string;
  workoutLog: { date: string } | null;
};

/**
 * The user's most recently logged working sets for each exercise in this
 * session, so the logger can pre-fill from last performance (progressive
 * overload) instead of the program target. Scoped to the signed-in user's own
 * WorkoutLogs for this session — only working sets are ever logged.
 */
export const GET = authedRoute<{ id: string }>(async ({ userId, db, params }) => {
  const { data, error } = await db
    .from("SetLog")
    .select(`exerciseId, setNumber, reps, load, workoutLogId, workoutLog:WorkoutLog!inner(date)`)
    // Prefill is "what you last worked with" — a ramp set would drag it down.
    .eq("warmup", false)
    .eq("workoutLog.userId", userId)
    .eq("workoutLog.sessionId", params.id);

  if (error) return serverError(error.message);

  const rows: SetLogRow[] = ((data ?? []) as unknown as Row[]).map((r) => ({
    exerciseId: r.exerciseId,
    setNumber: r.setNumber,
    reps: r.reps,
    load: r.load,
    workoutLogId: r.workoutLogId,
    date: r.workoutLog?.date ?? "",
  }));

  return NextResponse.json({ lastByExercise: latestSetsByExercise(rows) });
});

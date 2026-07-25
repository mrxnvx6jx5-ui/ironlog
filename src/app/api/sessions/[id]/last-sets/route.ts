import { authed } from "@/lib/api-auth";
import { NextResponse } from "next/server";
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
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const { error: authError, userId, db: supabase } = await authed();
    if (authError) return authError;

    const { data, error } = await supabase
      .from("SetLog")
      .select(`exerciseId, setNumber, reps, load, workoutLogId, workoutLog:WorkoutLog!inner(date)`)
      .eq("workoutLog.userId", userId)
      .eq("workoutLog.sessionId", id);

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    const rows: SetLogRow[] = ((data ?? []) as unknown as Row[]).map((r) => ({
      exerciseId: r.exerciseId,
      setNumber: r.setNumber,
      reps: r.reps,
      load: r.load,
      workoutLogId: r.workoutLogId,
      date: r.workoutLog?.date ?? "",
    }));

    return NextResponse.json({ lastByExercise: latestSetsByExercise(rows) });
  } catch (err) {
    console.error("GET /api/sessions/[id]/last-sets error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

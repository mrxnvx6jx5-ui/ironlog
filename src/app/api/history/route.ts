import { createClient } from "@/lib/supabase/server";
import { NextResponse } from "next/server";
import type { HistoryWorkout } from "@/lib/history/stats";

type RawSet = {
  setNumber: number;
  reps: number;
  load: number;
  rpe: number | null;
  exercise: { name: string } | null;
};
type RawFeedback = {
  energyLevel: number;
  sleepQuality: number;
  soreness: number;
  motivation: number;
  perceivedDifficulty: number;
  notes: string | null;
};
type RawWorkout = {
  id: string;
  date: string;
  notes: string | null;
  session: { name: string } | null;
  sets: RawSet[] | null;
  feedback: RawFeedback[] | null;
};

export async function GET() {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { data, error } = await supabase
      .from("WorkoutLog")
      .select(
        `id, date, notes,
         session:Session(name),
         sets:SetLog(setNumber, reps, load, rpe, exercise:Exercise(name)),
         feedback:TrainingFeedback(energyLevel, sleepQuality, soreness, motivation, perceivedDifficulty, notes)`
      )
      .eq("userId", user.id)
      .order("date", { ascending: false });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const workouts: HistoryWorkout[] = ((data ?? []) as unknown as RawWorkout[]).map((w) => {
      const fb = w.feedback?.[0] ?? null;
      return {
        id: w.id,
        date: w.date,
        notes: w.notes,
        sessionName: w.session?.name ?? null,
        feedback: fb
          ? {
              energyLevel: fb.energyLevel,
              sleepQuality: fb.sleepQuality,
              soreness: fb.soreness,
              motivation: fb.motivation,
              perceivedDifficulty: fb.perceivedDifficulty,
              notes: fb.notes,
            }
          : null,
        sets: (w.sets ?? []).map((s) => ({
          exerciseName: s.exercise?.name ?? "",
          setNumber: s.setNumber,
          reps: s.reps,
          load: s.load,
          rpe: s.rpe,
        })),
      };
    });

    return NextResponse.json({ workouts });
  } catch (error) {
    console.error("GET /api/history error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

/** Delete all of the user's workout history (logs, sets, and workout feedback). */
export async function DELETE() {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Feedback first (its workoutLog FK isn't ON DELETE CASCADE); WorkoutLog
    // deletion then cascades to SetLog.
    const { error: fbError } = await supabase.from("TrainingFeedback").delete().eq("userId", user.id);
    if (fbError) {
      return NextResponse.json({ error: fbError.message }, { status: 500 });
    }
    const { error: logError } = await supabase.from("WorkoutLog").delete().eq("userId", user.id);
    if (logError) {
      return NextResponse.json({ error: logError.message }, { status: 500 });
    }

    return NextResponse.json({ deleted: true });
  } catch (error) {
    console.error("DELETE /api/history error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

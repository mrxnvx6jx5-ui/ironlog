import { NextResponse } from "next/server";
import { authedRoute, serverError } from "@/lib/api-route";
import type { HistoryWorkout } from "@/lib/history/stats";

type RawSet = {
  id: string;
  setNumber: number;
  reps: number;
  load: number;
  rpe: number | null;
  warmup?: boolean | null;
  durationSeconds: number | null;
  distanceMeters: number | null;
  originalLoad: number | null;
  loadConfirmedAt: string | null;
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

export const GET = authedRoute(async ({ userId, db }) => {
  const { data, error } = await db
    .from("WorkoutLog")
    .select(
      `id, date, notes,
       session:Session(name),
       sets:SetLog(id, setNumber, reps, load, rpe, warmup, durationSeconds, distanceMeters, originalLoad, loadConfirmedAt, exercise:Exercise(name)),
       feedback:TrainingFeedback(energyLevel, sleepQuality, soreness, motivation, perceivedDifficulty, notes)`,
    )
    .eq("userId", userId)
    .order("date", { ascending: false });

  if (error) return serverError(error.message);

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
        id: s.id,
        exerciseName: s.exercise?.name ?? "",
        setNumber: s.setNumber,
        reps: s.reps,
        load: s.load,
        rpe: s.rpe,
        warmup: s.warmup ?? false,
        durationSeconds: s.durationSeconds,
        distanceMeters: s.distanceMeters,
        originalLoad: s.originalLoad,
        loadConfirmedAt: s.loadConfirmedAt,
      })),
    };
  });

  return NextResponse.json({ workouts });
});

/** Delete all of the user's workout history (logs, sets, and workout feedback). */
export const DELETE = authedRoute(async ({ userId, db }) => {
  // Feedback first (its workoutLog FK isn't ON DELETE CASCADE); WorkoutLog
  // deletion then cascades to SetLog.
  const { error: fbError } = await db.from("TrainingFeedback").delete().eq("userId", userId);
  if (fbError) return serverError(fbError.message);

  const { error: logError } = await db.from("WorkoutLog").delete().eq("userId", userId);
  if (logError) return serverError(logError.message);

  return NextResponse.json({ deleted: true });
});

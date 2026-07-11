import { authed } from "@/lib/api-auth";
import { NextResponse } from "next/server";
import { z } from "zod";

const logSchema = z.object({
  sessionId: z.string().uuid(),
  notes: z.string().optional(),
  durationSeconds: z.number().int().min(0).max(86400).optional(),
  sets: z.array(z.object({
    exerciseId: z.string().uuid(),
    setNumber: z.number().int().min(1),
    reps: z.number().int().min(0),
    load: z.number().min(0),
    rpe: z.number().min(1).max(10).optional(),
  })),
});

export async function POST(request: Request) {
  try {
    const { error: authError, userId, db: supabase } = await authed();
    if (authError) return authError;
    const body = await request.json();
    const result = logSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json({ error: "Invalid input" }, { status: 422 });
    }
    const { data: workoutLog, error: logError } = await supabase
      .from("WorkoutLog")
      .insert({ sessionId: result.data.sessionId, userId: userId, notes: result.data.notes ?? null, durationSeconds: result.data.durationSeconds ?? null })
      .select()
      .single();
    if (logError) return NextResponse.json({ error: logError.message }, { status: 500 });
    if (result.data.sets.length > 0) {
      const { error: setsError } = await supabase.from("SetLog").insert(
        result.data.sets.map(set => ({
          workoutLogId: workoutLog.id,
          exerciseId: set.exerciseId,
          setNumber: set.setNumber,
          reps: set.reps,
          load: set.load,
          rpe: set.rpe ?? null,
        }))
      );
      if (setsError) return NextResponse.json({ error: setsError.message }, { status: 500 });
    }
    return NextResponse.json(workoutLog, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

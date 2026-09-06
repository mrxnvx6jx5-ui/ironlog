import { NextResponse } from "next/server";
import { z } from "zod";
import { authedRoute, parseBody, serverError } from "@/lib/api-route";

const logSchema = z.object({
  sessionId: z.string().uuid(),
  notes: z.string().optional(),
  durationSeconds: z.number().int().min(0).max(86400).optional(),
  sets: z.array(z.object({
    exerciseId: z.string().uuid(),
    setNumber: z.number().int().min(1),
    reps: z.number().int().min(0),
    /** Seconds held, for a timed movement. Sent alongside reps (which is 1). */
    durationSeconds: z.number().int().min(0).max(3600).nullable().optional(),
    /** Which side a per-side effort was for. Null/absent on a two-sided movement. */
    side: z.enum(["L", "R"]).nullable().optional(),
    load: z.number().min(0),
    rpe: z.number().min(1).max(10).optional(),
    /** Ramp-up rather than a working set. Readers that measure training exclude these. */
    warmup: z.boolean().optional(),
  })),
});

/** Record a completed workout and its sets. */
export const POST = authedRoute(async ({ userId, db, request }) => {
  const body = await parseBody(request, logSchema);
  if (!body.ok) return body.response;

  const { data: workoutLog, error: logError } = await db
    .from("WorkoutLog")
    .insert({
      sessionId: body.data.sessionId,
      userId,
      notes: body.data.notes ?? null,
      durationSeconds: body.data.durationSeconds ?? null,
    })
    .select()
    .single();

  if (logError) return serverError(logError.message);

  if (body.data.sets.length > 0) {
    const { error: setsError } = await db.from("SetLog").insert(
      body.data.sets.map((set) => ({
        workoutLogId: workoutLog.id,
        exerciseId: set.exerciseId,
        setNumber: set.setNumber,
        reps: set.reps,
        side: set.side ?? null,
        durationSeconds: set.durationSeconds ?? null,
        load: set.load,
        rpe: set.rpe ?? null,
        warmup: set.warmup ?? false,
      })),
    );
    if (setsError) return serverError(setsError.message);
  }

  return NextResponse.json(workoutLog, { status: 201 });
});

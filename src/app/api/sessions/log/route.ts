import { NextResponse } from "next/server";
import { z } from "zod";
import { authedRoute, parseBody, serverError } from "@/lib/api-route";
import { assertSessionOwner } from "@/lib/api-session";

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
    /** Metres covered, for a distance-based movement. Sent alongside reps (which is 1). */
    distanceMeters: z.number().min(0).max(100_000).nullable().optional(),
    /** Which side a per-side effort was for. Null/absent on a two-sided movement. */
    side: z.enum(["L", "R"]).nullable().optional(),
    load: z.number().min(0),
    rpe: z.number().min(1).max(10).optional(),
    /** Ramp-up rather than a working set. Readers that measure training exclude these. */
    warmup: z.boolean().optional(),
  })),
});

/**
 * Record a completed workout and its sets.
 *
 * Ownership used to go unchecked here entirely — any signed-in athlete could
 * log against any `sessionId`, since the service-role client bypasses RLS
 * and nothing stood between this insert and someone else's session. Fixed by
 * reusing the same `assertSessionOwner` every other write-to-a-session route
 * goes through — which also makes Malvern FC's shared session loggable by
 * everyone, since that's the one case it allows past ownership.
 */
export const POST = authedRoute(async ({ userId, db, request }) => {
  const body = await parseBody(request, logSchema);
  if (!body.ok) return body.response;

  const owns = await assertSessionOwner(db, body.data.sessionId, userId);
  if (!owns.ok) return owns.response;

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
        distanceMeters: set.distanceMeters ?? null,
        load: set.load,
        rpe: set.rpe ?? null,
        warmup: set.warmup ?? false,
      })),
    );
    if (setsError) return serverError(setsError.message);
  }

  return NextResponse.json(workoutLog, { status: 201 });
});

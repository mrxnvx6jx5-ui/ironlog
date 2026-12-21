import { NextResponse } from "next/server";
import { z } from "zod";
import { authedRoute, badRequest, parseBody, serverError } from "@/lib/api-route";
import { assertSessionOwner } from "@/lib/api-session";
import { normaliseTimedPrescription } from "@/lib/workout/duration";

// Library-only: an exercise is added by referencing an active LibraryExercise,
// never by free-text name.
const createExerciseSchema = z.object({
  sessionId: z.string().uuid(),
  libraryExerciseId: z.string().uuid(),
  sets: z.number().int().min(1),
  reps: z.string().min(1),
  /** Seconds per set for a held movement. Omit for anything counted in reps. */
  durationSeconds: z.number().int().min(1).max(3600).optional().nullable(),
  /** Metres per set for a distance-based movement. Omit for anything else. */
  distanceMeters: z.number().positive().max(100_000).optional().nullable(),
  loadTarget: z.number().optional(),
  restSeconds: z.number().int().min(0).max(3600).optional(),
  supersetGroup: z.string().max(8).optional().nullable(),
  notes: z.string().optional(),
  order: z.number().int().default(0),
});

export const POST = authedRoute(async ({ userId, db, request }) => {
  const body = await parseBody(request, createExerciseSchema);
  if (!body.ok) return body.response;

  // The session id comes from the request body, so it has to be proved to be
  // the caller's before anything is written into it.
  const owns = await assertSessionOwner(db, body.data.sessionId, userId);
  if (!owns.ok) return owns.response;

  // Resolve the library entry; its name is authoritative. Fail if it isn't a
  // current, active library exercise.
  const { data: lib } = await db
    .from("LibraryExercise")
    .select("id, name")
    .eq("id", body.data.libraryExerciseId)
    .eq("isActive", true)
    .eq("isArchived", false)
    .maybeSingle();
  if (!lib) return badRequest("That exercise is not in the active library.");

  // Same rule as every other way an exercise reaches the database (see
  // lib/workout/duration): a held movement gets time controls, not a reps
  // box, whether that's declared explicitly, written into reps as "30s", or
  // implied by the movement's own name.
  const timed = normaliseTimedPrescription(
    {
      reps: body.data.reps,
      durationSeconds: body.data.durationSeconds,
      distanceMeters: body.data.distanceMeters,
      notes: body.data.notes,
    },
    lib.name as string,
  );

  const { data: exercise, error } = await db
    .from("Exercise")
    .insert({
      sessionId: body.data.sessionId,
      libraryExerciseId: lib.id,
      name: lib.name,
      sets: body.data.sets,
      reps: timed.reps,
      durationSeconds: timed.durationSeconds,
      distanceMeters: timed.distanceMeters,
      perSide: timed.perSide,
      loadTarget: body.data.loadTarget ?? null,
      restSeconds: body.data.restSeconds ?? null,
      supersetGroup: body.data.supersetGroup ?? null,
      notes: timed.notes ?? null,
      order: body.data.order,
    })
    .select()
    .single();

  if (error) return serverError(error.message);
  return NextResponse.json(exercise, { status: 201 });
});

import { NextResponse } from "next/server";
import { z } from "zod";
import { authedRoute, badRequest, parseBody, serverError } from "@/lib/api-route";
import { assertSessionOwner } from "@/lib/api-session";
import { normaliseTimedPrescription } from "@/lib/workout/duration";

const bodySchema = z.object({
  libraryExerciseId: z.string().uuid(),
  sectionId: z.string().uuid().nullable().optional(),
  reps: z.string().min(1).max(20).default("10"),
  /** Seconds per set for a held movement. Omit for anything counted in reps. */
  durationSeconds: z.number().int().min(1).max(3600).nullable().optional(),
  /** Metres per set for a distance-based movement. Omit for anything else. */
  distanceMeters: z.number().positive().max(100_000).nullable().optional(),
  sets: z.number().int().min(1).max(30).default(3),
  loadTarget: z.number().nullable().optional(),
  restSeconds: z.number().int().min(0).max(3600).nullable().optional(),
  // Carried over when a travel-mode stand-in takes a programmed exercise's
  // place: the movement changes, the prescription shouldn't. Both default to
  // what a plain mid-workout addition has always got.
  warmupSets: z.number().int().min(0).max(10).optional(),
  role: z.enum(["warmup", "core", "accessory"]).optional(),
});

/**
 * Add a single library exercise to an existing session — used when the athlete
 * pulls a new exercise in mid-workout (e.g. to build a superset). Library-only
 * (closed vocabulary). Returns the created row with its library instructions /
 * video so the client can render it immediately.
 */
export const POST = authedRoute<{ id: string }>(async ({ userId, db, request, params }) => {
  const body = await parseBody(request, bodySchema, "Invalid request");
  if (!body.ok) return body.response;

  const owns = await assertSessionOwner(db, params.id, userId);
  if (!owns.ok) return owns.response;

  // Validate the exercise against the active library.
  const { data: lib } = await db
    .from("LibraryExercise")
    .select("id, name")
    .eq("id", body.data.libraryExerciseId)
    .eq("isActive", true)
    .eq("isArchived", false)
    .maybeSingle();
  if (!lib) return badRequest("That exercise is not in the active library.");

  // Place it after everything else in the session.
  const { data: last } = await db
    .from("Exercise")
    .select("order")
    .eq("sessionId", params.id)
    .order("order", { ascending: false })
    .limit(1)
    .maybeSingle();
  const nextOrder = ((last?.order as number | undefined) ?? -1) + 1;

  // Explicit duration wins; otherwise a time hidden in the reps string is
  // honoured ("30s"), and failing both, a movement the library names as a hold
  // gets a sensible default rather than a reps box it can't use. Same rule as
  // every other way an exercise reaches the database — see lib/workout/duration.
  const timed = normaliseTimedPrescription(
    { reps: body.data.reps, durationSeconds: body.data.durationSeconds, distanceMeters: body.data.distanceMeters },
    lib.name as string,
  );

  const { data: created, error } = await db
    .from("Exercise")
    .insert({
      sessionId: params.id,
      sectionId: body.data.sectionId ?? null,
      libraryExerciseId: body.data.libraryExerciseId,
      name: lib.name as string,
      sets: body.data.sets,
      warmupSets: body.data.warmupSets ?? 0,
      role: body.data.role ?? "accessory",
      // A timed movement is one effort per set, so reps is 1 and the time
      // carries the prescription. Falls back to the library's own naming when
      // the caller didn't say — pulling in a plank should offer a clock.
      reps: timed.reps.trim(),
      durationSeconds: timed.durationSeconds,
      distanceMeters: timed.distanceMeters,
      // "30s each side" pulled in mid-workout logs a left and a right record,
      // the same as one the program prescribed.
      perSide: timed.perSide,
      loadTarget: body.data.loadTarget ?? null,
      restSeconds: body.data.restSeconds ?? null,
      order: nextOrder,
      // Mid-workout addition — excluded from the session template so it logs
      // today but doesn't recur (see GET filters).
      ephemeral: true,
    })
    .select("*, library:LibraryExercise(instructions, videoUrl, category, content:ExerciseContent(cues, commonMistake))")
    .single();
  if (error) return serverError(error.message);

  return NextResponse.json(created, { status: 201 });
});

/**
 * Remove an exercise from a session (e.g. one added mid-workout). Ownership-
 * scoped, and refuses to delete anything with logged sets so workout history is
 * never destroyed. Pass the exercise id as ?exerciseId=…
 */
export const DELETE = authedRoute<{ id: string }>(async ({ userId, db, request, params }) => {
  const exerciseId = new URL(request.url).searchParams.get("exerciseId");
  if (!exerciseId) return badRequest("exerciseId is required");

  const owns = await assertSessionOwner(db, params.id, userId);
  if (!owns.ok) return owns.response;

  const { data: ex } = await db
    .from("Exercise")
    .select("id")
    .eq("id", exerciseId)
    .eq("sessionId", params.id)
    .maybeSingle();
  if (!ex) return badRequest("Exercise not found in this session", 404);

  // Never destroy logged history.
  const { count } = await db
    .from("SetLog")
    .select("id", { count: "exact", head: true })
    .eq("exerciseId", exerciseId);
  if ((count ?? 0) > 0) {
    return badRequest("This exercise has logged sets and can't be removed.", 409);
  }

  const { error } = await db.from("Exercise").delete().eq("id", exerciseId).eq("sessionId", params.id);
  if (error) return serverError(error.message);

  return NextResponse.json({ deleted: true });
});

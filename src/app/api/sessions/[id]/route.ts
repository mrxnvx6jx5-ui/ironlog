import { NextResponse } from "next/server";
import { authedRoute, badRequest } from "@/lib/api-route";

/**
 * A session and its exercises, for the logger.
 *
 * Ownership is two-branched: a freestyle session is owned directly
 * (`Session.userId`), a program session through its program
 * (`Session.programId -> Program.userId`). Both are checked — the service-role
 * client bypasses RLS, so fetching by id alone let any signed-in user read any
 * session, and every exercise in it, by id.
 *
 * One standing exception: a session whose program has `isShared = true`
 * (Malvern FC — see src/lib/malvern-fc.ts and assertSessionOwner's own
 * doc-comment) is readable by every signed-in athlete, not just its owner.
 */
export const GET = authedRoute<{ id: string }>(async ({ userId, db, params }) => {
  const { data: session, error } = await db
    .from("Session")
    .select(`*, program:Program(userId, isShared), sections:WorkoutSection(*), exercises:Exercise(*, library:LibraryExercise(instructions, videoUrl, category, equipment, muscleGroup, content:ExerciseContent(cues, commonMistake)))`)
    .eq("id", params.id)
    .single();

  if (error || !session) return badRequest("Session not found", 404);

  const row = session as {
    userId?: string | null;
    program?: { userId?: string | null; isShared?: boolean } | null;
    exercises?: Array<{ ephemeral?: boolean }>;
  };

  if (row.userId !== userId && row.program?.userId !== userId && !row.program?.isShared) {
    // 404 rather than 403 — a wrong-owner request shouldn't confirm the id exists.
    return badRequest("Session not found", 404);
  }

  // Drop ephemeral (mid-workout-added) exercises — they log today but don't
  // belong to the session template, so they never recur.
  if (Array.isArray(row.exercises)) row.exercises = row.exercises.filter((e) => !e.ephemeral);
  // The ownership join is an implementation detail, not part of the response.
  delete row.program;

  return NextResponse.json(session);
});

import { authed } from "@/lib/api-auth";
import { NextResponse } from "next/server";

/**
 * A session and its exercises, for the logger.
 *
 * Ownership is two-branched: a freestyle session is owned directly
 * (`Session.userId`), a program session through its program
 * (`Session.programId -> Program.userId`). Both are checked — the service-role
 * client bypasses RLS, so fetching by id alone let any signed-in user read any
 * session, and every exercise in it, by id.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const { error: authError, userId, db: supabase } = await authed();
    if (authError) return authError;

    const { data: session, error } = await supabase
      .from("Session")
      .select(`*, program:Program(userId), sections:WorkoutSection(*), exercises:Exercise(*, library:LibraryExercise(instructions, videoUrl, category, equipment, muscleGroup))`)
      .eq("id", id)
      .single();

    if (error || !session) {
      return NextResponse.json({ error: "Session not found" }, { status: 404 });
    }

    const row = session as {
      userId?: string | null;
      program?: { userId?: string | null } | null;
      exercises?: Array<{ ephemeral?: boolean }>;
    };

    if (row.userId !== userId && row.program?.userId !== userId) {
      // 404 rather than 403 — a wrong-owner request shouldn't confirm the id exists.
      return NextResponse.json({ error: "Session not found" }, { status: 404 });
    }

    // Drop ephemeral (mid-workout-added) exercises — they log today but don't
    // belong to the session template, so they never recur.
    if (Array.isArray(row.exercises)) row.exercises = row.exercises.filter((e) => !e.ephemeral);
    // The ownership join is an implementation detail, not part of the response.
    delete row.program;

    return NextResponse.json(session);
  } catch {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

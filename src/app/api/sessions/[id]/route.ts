import { authed } from "@/lib/api-auth";
import { NextResponse } from "next/server";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const { error: authError, db: supabase } = await authed();
    if (authError) return authError;

    const { data: session, error } = await supabase
      .from("Session")
      .select(`*, sections:WorkoutSection(*), exercises:Exercise(*, library:LibraryExercise(instructions, videoUrl, category, equipment, muscleGroup))`)
      .eq("id", id)
      .single();

    if (error || !session) {
      return NextResponse.json({ error: "Session not found" }, { status: 404 });
    }

    // Drop ephemeral (mid-workout-added) exercises — they log today but don't
    // belong to the session template, so they never recur.
    const s = session as { exercises?: Array<{ ephemeral?: boolean }> };
    if (Array.isArray(s.exercises)) s.exercises = s.exercises.filter((e) => !e.ephemeral);

    return NextResponse.json(session);
  } catch {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
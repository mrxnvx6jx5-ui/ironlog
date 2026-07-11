import { authed } from "@/lib/api-auth";
import { NextResponse } from "next/server";

/** The active exercise library — the only exercises a user may add to a session. */
export async function GET() {
  try {
    const { error: authError, db: supabase } = await authed();
    if (authError) return authError;

    const { data, error } = await supabase
      .from("LibraryExercise")
      .select("id, name, category, muscleGroup, equipment")
      .eq("isActive", true)
      .order("name", { ascending: true });

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ exercises: data ?? [] });
  } catch (error) {
    console.error("GET /api/library error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

import { authed } from "@/lib/api-auth";
import { NextResponse } from "next/server";
import { z } from "zod";

// Library-only: an exercise is added by referencing an active LibraryExercise,
// never by free-text name.
const createExerciseSchema = z.object({
  sessionId: z.string().uuid(),
  libraryExerciseId: z.string().uuid(),
  sets: z.number().int().min(1),
  reps: z.string().min(1),
  loadTarget: z.number().optional(),
  restSeconds: z.number().int().min(0).max(3600).optional(),
  supersetGroup: z.string().max(8).optional().nullable(),
  notes: z.string().optional(),
  order: z.number().int().default(0),
});

export async function POST(request: Request) {
  try {
    const { error: authError, db: supabase } = await authed();
    if (authError) return authError;

    const body = await request.json();
    const result = createExerciseSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json({ error: "Invalid input", details: result.error.flatten() }, { status: 422 });
    }

    // Resolve the library entry; its name is authoritative. Fail if it isn't a
    // current, active library exercise.
    const { data: lib } = await supabase
      .from("LibraryExercise")
      .select("id, name")
      .eq("id", result.data.libraryExerciseId)
      .eq("isActive", true)
      .maybeSingle();
    if (!lib) {
      return NextResponse.json({ error: "That exercise is not in the active library." }, { status: 422 });
    }

    const { data: exercise, error } = await supabase
      .from("Exercise")
      .insert({
        sessionId: result.data.sessionId,
        libraryExerciseId: lib.id,
        name: lib.name,
        sets: result.data.sets,
        reps: result.data.reps,
        loadTarget: result.data.loadTarget ?? null,
        restSeconds: result.data.restSeconds ?? null,
        supersetGroup: result.data.supersetGroup ?? null,
        notes: result.data.notes ?? null,
        order: result.data.order,
      })
      .select()
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json(exercise, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
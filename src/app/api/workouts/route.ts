import { createClient } from "@/lib/supabase/server";
import { NextResponse } from "next/server";
import { z } from "zod";

const createExerciseSchema = z.object({
  sessionId: z.string().uuid(),
  name: z.string().min(1).max(100),
  sets: z.number().int().min(1),
  reps: z.string().min(1),
  loadTarget: z.number().optional(),
  notes: z.string().optional(),
  order: z.number().int().default(0),
});

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const result = createExerciseSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json({ error: "Invalid input", details: result.error.flatten() }, { status: 422 });
    }

    const { data: exercise, error } = await supabase
      .from("Exercise")
      .insert({
        sessionId: result.data.sessionId,
        name: result.data.name,
        sets: result.data.sets,
        reps: result.data.reps,
        loadTarget: result.data.loadTarget ?? null,
        notes: result.data.notes ?? null,
        order: result.data.order,
      })
      .select()
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json(exercise, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
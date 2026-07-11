import { authed } from "@/lib/api-auth";
import { NextResponse } from "next/server";
import { z } from "zod";

const createExerciseSchema = z.object({
  sessionId: z.string().uuid(),
  name: z.string().min(1).max(100),
  sets: z.number().int().min(1),
  reps: z.string().min(1),
  loadTarget: z.number().optional(),
  restSeconds: z.number().int().min(0).max(3600).optional(),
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

    const { data: exercise, error } = await supabase
      .from("Exercise")
      .insert({
        sessionId: result.data.sessionId,
        name: result.data.name,
        sets: result.data.sets,
        reps: result.data.reps,
        loadTarget: result.data.loadTarget ?? null,
        restSeconds: result.data.restSeconds ?? null,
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
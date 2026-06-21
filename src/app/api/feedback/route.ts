import { createClient } from "@/lib/supabase/server";
import { NextResponse } from "next/server";
import { z } from "zod";

const feedbackSchema = z.object({
  workoutLogId: z.string().uuid().optional(),
  energyLevel: z.number().int().min(1).max(5),
  sleepQuality: z.number().int().min(1).max(5),
  soreness: z.number().int().min(1).max(5),
  motivation: z.number().int().min(1).max(5),
  perceivedDifficulty: z.number().int().min(1).max(5),
  notes: z.string().max(500).optional(),
});

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const result = feedbackSchema.safeParse(body);

    if (!result.success) {
      return NextResponse.json(
        { error: "Invalid input", details: result.error.flatten() },
        { status: 422 }
      );
    }

    const { data: feedback, error } = await supabase
      .from("TrainingFeedback")
      .insert({
        userId: user.id,
        workoutLogId: result.data.workoutLogId ?? null,
        energyLevel: result.data.energyLevel,
        sleepQuality: result.data.sleepQuality,
        soreness: result.data.soreness,
        motivation: result.data.motivation,
        perceivedDifficulty: result.data.perceivedDifficulty,
        notes: result.data.notes ?? null,
      })
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json(feedback, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
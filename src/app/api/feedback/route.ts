import { NextResponse } from "next/server";
import { z } from "zod";
import { authedRoute, parseBody, serverError } from "@/lib/api-route";

const feedbackSchema = z.object({
  workoutLogId: z.string().uuid().optional(),
  energyLevel: z.number().int().min(1).max(5),
  sleepQuality: z.number().int().min(1).max(5),
  soreness: z.number().int().min(1).max(5),
  motivation: z.number().int().min(1).max(5),
  perceivedDifficulty: z.number().int().min(1).max(5),
  notes: z.string().max(500).optional(),
});

/** Record post-session feedback. Feeds the AI coach's deload triggers. */
export const POST = authedRoute(async ({ userId, db, request }) => {
  const body = await parseBody(request, feedbackSchema);
  if (!body.ok) return body.response;

  const { data: feedback, error } = await db
    .from("TrainingFeedback")
    .insert({
      userId,
      workoutLogId: body.data.workoutLogId ?? null,
      energyLevel: body.data.energyLevel,
      sleepQuality: body.data.sleepQuality,
      soreness: body.data.soreness,
      motivation: body.data.motivation,
      perceivedDifficulty: body.data.perceivedDifficulty,
      notes: body.data.notes ?? null,
    })
    .select()
    .single();

  if (error) return serverError(error.message);
  return NextResponse.json(feedback, { status: 201 });
});

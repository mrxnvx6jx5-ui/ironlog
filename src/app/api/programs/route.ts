import { NextResponse } from "next/server";
import { z } from "zod";
import { authedRoute, parseBody, serverError } from "@/lib/api-route";

const createProgramSchema = z.object({
  name: z.string().min(1, "Program name is required").max(100),
  description: z.string().max(500).optional(),
  goal: z.string().max(200).optional(),
});

export const GET = authedRoute(async ({ userId, db }) => {
  const { data: programs, error } = await db
    .from("Program")
    .select(`*, sessions:Session(*, exercises:Exercise(*))`)
    .eq("userId", userId)
    .eq("isArchived", false)
    .order("createdAt", { ascending: false });

  if (error) return serverError(error.message);

  // Ephemeral (mid-workout-added) exercises aren't part of the template.
  for (const p of (programs ?? []) as Array<{ sessions?: Array<{ exercises?: Array<{ ephemeral?: boolean }> }> }>) {
    for (const sess of p.sessions ?? []) {
      if (Array.isArray(sess.exercises)) sess.exercises = sess.exercises.filter((e) => !e.ephemeral);
    }
  }

  return NextResponse.json(programs);
});

export const POST = authedRoute(async ({ userId, db, request }) => {
  const body = await parseBody(request, createProgramSchema);
  if (!body.ok) return body.response;

  const { data: program, error } = await db
    .from("Program")
    .insert({
      userId,
      name: body.data.name,
      description: body.data.description ?? null,
      goal: body.data.goal ?? null,
      isActive: false,
    })
    .select()
    .single();

  if (error) return serverError(error.message);
  return NextResponse.json(program, { status: 201 });
});

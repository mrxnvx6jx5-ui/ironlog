import { NextResponse } from "next/server";
import { z } from "zod";
import { authedRoute, badRequest, parseBody, serverError } from "@/lib/api-route";

const createSessionSchema = z.object({
  programId: z.string().uuid().optional(),
  freestyle: z.boolean().optional(),
  name: z.string().min(1).max(100),
  dayOfWeek: z.number().int().min(0).max(6).optional(),
  order: z.number().int().default(0),
});

export const POST = authedRoute(async ({ userId, db, request }) => {
  const body = await parseBody(request, createSessionSchema);
  if (!body.ok) return body.response;

  // Freestyle session: owned directly by the user, no program.
  if (body.data.freestyle || !body.data.programId) {
    const { data: session, error } = await db
      .from("Session")
      .insert({ userId, isFreestyle: true, name: body.data.name, order: body.data.order })
      .select()
      .single();
    if (error) return serverError(error.message);
    return NextResponse.json(session, { status: 201 });
  }

  // Program session: verify the program belongs to the user.
  const { data: program } = await db
    .from("Program")
    .select("id")
    .eq("id", body.data.programId)
    .eq("userId", userId)
    .single();

  if (!program) return badRequest("Program not found", 404);

  const { data: session, error } = await db
    .from("Session")
    .insert({
      programId: body.data.programId,
      name: body.data.name,
      dayOfWeek: body.data.dayOfWeek ?? null,
      order: body.data.order,
    })
    .select()
    .single();

  if (error) return serverError(error.message);
  return NextResponse.json(session, { status: 201 });
});

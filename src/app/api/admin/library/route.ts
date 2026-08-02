import { NextResponse } from "next/server";
import { z } from "zod";
import { adminRoute } from "@/lib/admin/route";
import { badRequest, parseBody, serverError } from "@/lib/api-route";

/** Full library (active + inactive) for the admin catalogue manager. */
export const GET = adminRoute(async ({ db }) => {
  const { data, error } = await db
    .from("LibraryExercise")
    .select("id, name, category, muscleGroup, equipment, instructions, videoUrl, isActive, createdAt")
    .order("name", { ascending: true });
  if (error) return serverError(error.message);
  return NextResponse.json({ exercises: data ?? [] });
});

// name, category, muscleGroup, instructions are mandatory; equipment + video optional.
const createSchema = z.object({
  name: z.string().min(1).max(100),
  category: z.string().min(1).max(40),
  muscleGroup: z.string().min(1).max(40),
  instructions: z.string().min(1).max(4000),
  equipment: z.string().max(40).optional().nullable(),
  videoUrl: z.string().max(500).optional().nullable(),
});

/** Add a new exercise to the catalogue. */
export const POST = adminRoute(async ({ db, request }) => {
  const body = await parseBody(
    request,
    createSchema,
    "Name, category, muscle group and instructions are required.",
  );
  if (!body.ok) return body.response;

  const { data, error } = await db
    .from("LibraryExercise")
    .insert({
      name: body.data.name.trim(),
      category: body.data.category.trim(),
      muscleGroup: body.data.muscleGroup.trim(),
      instructions: body.data.instructions.trim(),
      equipment: body.data.equipment || null,
      videoUrl: body.data.videoUrl || null,
    })
    .select()
    .single();
  if (error) {
    const msg = error.code === "23505" ? "An exercise with that name already exists." : error.message;
    return badRequest(msg, 409);
  }
  return NextResponse.json(data, { status: 201 });
});

const patchSchema = z.object({
  id: z.string().uuid(),
  isActive: z.boolean().optional(),
  category: z.string().max(40).optional().nullable(),
  muscleGroup: z.string().max(40).optional().nullable(),
  equipment: z.string().max(40).optional().nullable(),
  instructions: z.string().max(4000).optional().nullable(),
  videoUrl: z.string().max(500).optional().nullable(),
});

/** Toggle active state or edit metadata. */
export const PATCH = adminRoute(async ({ db, request }) => {
  const body = await parseBody(request, patchSchema);
  if (!body.ok) return body.response;

  const { id, ...rest } = body.data;
  const update: Record<string, unknown> = {};
  // Only fields actually present are written — an absent key means "leave it",
  // which is not the same as an explicit null ("clear it").
  if (rest.isActive !== undefined) update.isActive = rest.isActive;
  if (rest.category !== undefined) update.category = rest.category;
  if (rest.muscleGroup !== undefined) update.muscleGroup = rest.muscleGroup;
  if (rest.equipment !== undefined) update.equipment = rest.equipment;
  if (rest.instructions !== undefined) update.instructions = rest.instructions;
  if (rest.videoUrl !== undefined) update.videoUrl = rest.videoUrl;
  if (Object.keys(update).length === 0) return badRequest("Nothing to update");

  const { data, error } = await db
    .from("LibraryExercise")
    .update(update)
    .eq("id", id)
    .select()
    .maybeSingle();
  if (error) return serverError(error.message);
  if (!data) return badRequest("Not found", 404);
  return NextResponse.json(data);
});

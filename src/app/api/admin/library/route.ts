import { NextResponse } from "next/server";
import { z } from "zod";
import { adminRoute } from "@/lib/admin/route";
import { badRequest, parseBody, serverError } from "@/lib/api-route";
import { readAllPages } from "@/lib/programs/library-reader";
import { LIBRARY_SELECT, shapeLibraryRow, statusOf, type LibraryRow } from "@/lib/admin/library-row";

/**
 * Full library (every status) for the admin catalogue manager. Paged
 * (docs/admin-ui.md finding #1) rather than a single request, which silently
 * truncated at 1,000 rows against a library of ~1,680 — see
 * src/lib/programs/library-reader.ts.
 */
export const GET = adminRoute(async ({ db }) => {
  const { data, error } = await readAllPages((from, to) =>
    db
      .from("LibraryExercise")
      .select(LIBRARY_SELECT)
      .order("name", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to),
  );
  if (error) return serverError(error.message);

  // The untyped client infers an embedded to-one relation as an array —
  // same cast session-view.ts uses for the identical ExerciseContent embed.
  const rows = (data ?? []) as unknown as LibraryRow[];
  return NextResponse.json({ exercises: rows.map(shapeLibraryRow) });
});

const disciplinesSchema = z.array(z.enum(["yoga", "pilates"])).max(2);

// name, category, muscleGroup, instructions are mandatory; equipment + video optional.
const createSchema = z.object({
  name: z.string().min(1).max(100),
  category: z.string().min(1).max(40),
  muscleGroup: z.string().min(1).max(40),
  instructions: z.string().min(1).max(4000),
  equipment: z.string().max(40).optional().nullable(),
  videoUrl: z.string().max(500).optional().nullable(),
  disciplines: disciplinesSchema.optional(),
});

/** Add a new exercise to the catalogue. Always hand-authored here, never from
 *  GitHub or the legacy import — see docs/admin-ui.md finding #5. */
export const POST = adminRoute(async ({ db, request }) => {
  const body = await parseBody(
    request,
    createSchema,
    "Name, category, muscle group and instructions are required.",
  );
  if (!body.ok) return body.response;
  const name = body.data.name.trim();

  // Checked up front, against every status — the unique constraint already
  // covers archived and inactive rows (there's no partial-uniqueness
  // condition), but it only ever said "already exists"; this says which one
  // (docs/admin-ui.md: "say which it matches").
  const { data: clash, error: lookupError } = await db
    .from("LibraryExercise")
    .select("isActive, isArchived")
    .eq("name", name)
    .maybeSingle();
  if (lookupError) return serverError(lookupError.message);
  if (clash) {
    return badRequest(`An exercise named "${name}" already exists (${statusOf(clash)}).`, 409);
  }

  const { data, error } = await db
    .from("LibraryExercise")
    .insert({
      name,
      category: body.data.category.trim(),
      muscleGroup: body.data.muscleGroup.trim(),
      instructions: body.data.instructions.trim(),
      equipment: body.data.equipment || null,
      videoUrl: body.data.videoUrl || null,
      disciplines: body.data.disciplines ?? [],
      source: "custom",
    })
    .select()
    .single();
  if (error) {
    // A second request can still land between the check above and this
    // insert — the unique constraint is the backstop for that race.
    const msg = error.code === "23505" ? `An exercise named "${name}" already exists.` : error.message;
    return badRequest(msg, 409);
  }
  return NextResponse.json(data, { status: 201 });
});

const patchSchema = z.object({
  id: z.string().uuid(),
  // Accepted only so it can be explicitly rejected below, rather than
  // silently dropped by the schema the way an undeclared field would be —
  // docs/admin-ui.md: "reject changes to ... names." Past workouts keep
  // their own copy of an exercise's name, and history/personal bests group
  // by it; renaming only the library would split them.
  name: z.string().optional(),
  isActive: z.boolean().optional(),
  category: z.string().max(40).optional().nullable(),
  muscleGroup: z.string().max(40).optional().nullable(),
  equipment: z.string().max(40).optional().nullable(),
  instructions: z.string().max(4000).optional().nullable(),
  videoUrl: z.string().max(500).optional().nullable(),
  disciplines: disciplinesSchema.optional(),
  cues: z.array(z.string().min(1).max(300)).max(20).optional().nullable(),
  commonMistake: z.string().max(300).optional().nullable(),
  source: z.enum(["github", "legacy", "custom"]).optional().nullable(),
});

/** Toggle status or edit metadata. Archived exercises and exercise names are
 *  read-only at this layer regardless of what a client sends — see
 *  docs/admin-ui.md's "Add and edit an exercise". */
export const PATCH = adminRoute(async ({ db, request }) => {
  const body = await parseBody(request, patchSchema);
  if (!body.ok) return body.response;

  const { id, name, cues, commonMistake, ...rest } = body.data;
  if (name !== undefined) {
    return badRequest("Exercise names can't be changed here — history and personal bests group by name.");
  }

  const { data: existing, error: lookupError } = await db
    .from("LibraryExercise")
    .select("isArchived")
    .eq("id", id)
    .maybeSingle();
  if (lookupError) return serverError(lookupError.message);
  if (!existing) return badRequest("Not found", 404);
  if (existing.isArchived) {
    return badRequest("Archived exercises are read-only.");
  }

  const update: Record<string, unknown> = {};
  // Only fields actually present are written — an absent key means "leave it",
  // which is not the same as an explicit null ("clear it").
  if (rest.isActive !== undefined) update.isActive = rest.isActive;
  if (rest.category !== undefined) update.category = rest.category;
  if (rest.muscleGroup !== undefined) update.muscleGroup = rest.muscleGroup;
  if (rest.equipment !== undefined) update.equipment = rest.equipment;
  if (rest.instructions !== undefined) update.instructions = rest.instructions;
  if (rest.videoUrl !== undefined) update.videoUrl = rest.videoUrl;
  if (rest.disciplines !== undefined) update.disciplines = rest.disciplines;
  if (rest.source !== undefined) update.source = rest.source;

  const hasCuesChange = cues !== undefined || commonMistake !== undefined;
  if (Object.keys(update).length === 0 && !hasCuesChange) return badRequest("Nothing to update");

  if (Object.keys(update).length > 0) {
    const { error } = await db.from("LibraryExercise").update(update).eq("id", id);
    if (error) return serverError(error.message);
  }

  if (hasCuesChange) {
    // One row per exercise (exerciseId unique) — upsert rather than assume
    // one already exists, since not every exercise has been through the
    // overhaul's rewrite yet.
    const { error } = await db.from("ExerciseContent").upsert(
      {
        exerciseId: id,
        ...(cues !== undefined ? { cues: cues ?? [] } : {}),
        ...(commonMistake !== undefined ? { commonMistake: commonMistake ?? "" } : {}),
        model: "admin",
      },
      { onConflict: "exerciseId" },
    );
    if (error) return serverError(error.message);
  }

  const { data: refetched, error } = await db
    .from("LibraryExercise")
    .select(LIBRARY_SELECT)
    .eq("id", id)
    .maybeSingle();
  if (error) return serverError(error.message);
  if (!refetched) return badRequest("Not found", 404);

  return NextResponse.json(shapeLibraryRow(refetched as unknown as LibraryRow));
});

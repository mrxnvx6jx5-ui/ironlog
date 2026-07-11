import { getAdminStatus } from "@/lib/admin/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { NextResponse } from "next/server";
import { z } from "zod";

async function requireAdmin(): Promise<NextResponse | null> {
  const status = await getAdminStatus();
  if (!status.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!status.isAllowlisted) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  return null;
}

/** Full library (active + inactive) for the admin catalogue manager. */
export async function GET() {
  const denied = await requireAdmin();
  if (denied) return denied;
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("LibraryExercise")
    .select("id, name, category, muscleGroup, equipment, isActive, createdAt")
    .order("name", { ascending: true });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ exercises: data ?? [] });
}

const createSchema = z.object({
  name: z.string().min(1).max(100),
  category: z.string().max(40).optional().nullable(),
  muscleGroup: z.string().max(40).optional().nullable(),
  equipment: z.string().max(40).optional().nullable(),
});

/** Add a new exercise to the catalogue. */
export async function POST(request: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const parsed = createSchema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Invalid input" }, { status: 422 });

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("LibraryExercise")
    .insert({
      name: parsed.data.name.trim(),
      category: parsed.data.category || null,
      muscleGroup: parsed.data.muscleGroup || null,
      equipment: parsed.data.equipment || null,
    })
    .select()
    .single();
  if (error) {
    const msg = error.code === "23505" ? "An exercise with that name already exists." : error.message;
    return NextResponse.json({ error: msg }, { status: 409 });
  }
  return NextResponse.json(data, { status: 201 });
}

const patchSchema = z.object({
  id: z.string().uuid(),
  isActive: z.boolean().optional(),
  category: z.string().max(40).optional().nullable(),
  muscleGroup: z.string().max(40).optional().nullable(),
  equipment: z.string().max(40).optional().nullable(),
});

/** Toggle active state or edit metadata. */
export async function PATCH(request: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const parsed = patchSchema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Invalid input" }, { status: 422 });

  const { id, ...rest } = parsed.data;
  const update: Record<string, unknown> = {};
  if (rest.isActive !== undefined) update.isActive = rest.isActive;
  if (rest.category !== undefined) update.category = rest.category;
  if (rest.muscleGroup !== undefined) update.muscleGroup = rest.muscleGroup;
  if (rest.equipment !== undefined) update.equipment = rest.equipment;
  if (Object.keys(update).length === 0) return NextResponse.json({ error: "Nothing to update" }, { status: 422 });

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("LibraryExercise")
    .update(update)
    .eq("id", id)
    .select()
    .maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(data);
}

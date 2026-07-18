import { authed } from "@/lib/api-auth";
import { NextResponse } from "next/server";
import { z } from "zod";

const bodySchema = z.object({
  libraryExerciseId: z.string().uuid(),
  sectionId: z.string().uuid().nullable().optional(),
  reps: z.string().min(1).max(20).default("10"),
  sets: z.number().int().min(1).max(30).default(3),
  loadTarget: z.number().nullable().optional(),
  restSeconds: z.number().int().min(0).max(3600).nullable().optional(),
});

/**
 * Add a single library exercise to an existing session — used when the athlete
 * pulls a new exercise in mid-workout (e.g. to build a superset). Library-only
 * (closed vocabulary). Returns the created row with its library instructions /
 * video so the client can render it immediately.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id: sessionId } = await params;
    const { error: authError, userId, db: supabase } = await authed();
    if (authError) return authError;

    const parsed = bodySchema.safeParse(await request.json().catch(() => ({})));
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid request" }, { status: 422 });
    }

    // Ownership: a session is the user's if they own it directly (freestyle) or
    // via its program.
    const { data: sess } = await supabase
      .from("Session")
      .select("id, userId, program:Program(userId)")
      .eq("id", sessionId)
      .maybeSingle();
    const sessionRow = sess as unknown as { userId: string | null; program: { userId: string } | null } | null;
    const ownerId = sessionRow?.userId ?? sessionRow?.program?.userId ?? null;
    if (!sessionRow || ownerId !== userId) {
      return NextResponse.json({ error: "Session not found" }, { status: 404 });
    }

    // Validate the exercise against the active library.
    const { data: lib } = await supabase
      .from("LibraryExercise")
      .select("id, name")
      .eq("id", parsed.data.libraryExerciseId)
      .eq("isActive", true)
      .maybeSingle();
    if (!lib) {
      return NextResponse.json({ error: "That exercise is not in the active library." }, { status: 422 });
    }

    // Place it after everything else in the session.
    const { data: last } = await supabase
      .from("Exercise")
      .select("order")
      .eq("sessionId", sessionId)
      .order("order", { ascending: false })
      .limit(1)
      .maybeSingle();
    const nextOrder = ((last?.order as number | undefined) ?? -1) + 1;

    const { data: created, error } = await supabase
      .from("Exercise")
      .insert({
        sessionId,
        sectionId: parsed.data.sectionId ?? null,
        libraryExerciseId: parsed.data.libraryExerciseId,
        name: lib.name as string,
        sets: parsed.data.sets,
        reps: parsed.data.reps.trim(),
        loadTarget: parsed.data.loadTarget ?? null,
        restSeconds: parsed.data.restSeconds ?? null,
        order: nextOrder,
        // Mid-workout addition — excluded from the session template so it logs
        // today but doesn't recur (see GET filters).
        ephemeral: true,
      })
      .select("*, library:LibraryExercise(instructions, videoUrl, category)")
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    return NextResponse.json(created, { status: 201 });
  } catch (err) {
    console.error("POST /api/sessions/[id]/exercises error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

/**
 * Remove an exercise from a session (e.g. one added mid-workout). Ownership-
 * scoped, and refuses to delete anything with logged sets so workout history is
 * never destroyed. Pass the exercise id as ?exerciseId=…
 */
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id: sessionId } = await params;
    const { error: authError, userId, db: supabase } = await authed();
    if (authError) return authError;

    const exerciseId = new URL(request.url).searchParams.get("exerciseId");
    if (!exerciseId) return NextResponse.json({ error: "exerciseId is required" }, { status: 422 });

    const { data: sess } = await supabase
      .from("Session")
      .select("id, userId, program:Program(userId)")
      .eq("id", sessionId)
      .maybeSingle();
    const sessionRow = sess as unknown as { userId: string | null; program: { userId: string } | null } | null;
    const ownerId = sessionRow?.userId ?? sessionRow?.program?.userId ?? null;
    if (!sessionRow || ownerId !== userId) {
      return NextResponse.json({ error: "Session not found" }, { status: 404 });
    }

    const { data: ex } = await supabase
      .from("Exercise")
      .select("id")
      .eq("id", exerciseId)
      .eq("sessionId", sessionId)
      .maybeSingle();
    if (!ex) return NextResponse.json({ error: "Exercise not found in this session" }, { status: 404 });

    // Never destroy logged history.
    const { count } = await supabase
      .from("SetLog")
      .select("id", { count: "exact", head: true })
      .eq("exerciseId", exerciseId);
    if ((count ?? 0) > 0) {
      return NextResponse.json({ error: "This exercise has logged sets and can't be removed." }, { status: 409 });
    }

    const { error } = await supabase.from("Exercise").delete().eq("id", exerciseId).eq("sessionId", sessionId);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    return NextResponse.json({ deleted: true });
  } catch (err) {
    console.error("DELETE /api/sessions/[id]/exercises error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

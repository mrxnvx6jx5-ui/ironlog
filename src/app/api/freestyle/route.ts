import { authed } from "@/lib/api-auth";
import { NextResponse } from "next/server";
import { z } from "zod";

const exSchema = z.object({
  libraryExerciseId: z.string().uuid(),
  sets: z.number().int().min(1).max(30).default(3),
  reps: z.string().min(1).max(20),
  loadTarget: z.number().optional().nullable(),
  restSeconds: z.number().int().min(0).max(3600).optional().nullable(),
});

const sectionSchema = z.object({
  name: z.string().min(1).max(60),
  type: z.enum(["reps", "superset", "amrap", "interval"]),
  timeCapSeconds: z.number().int().min(0).max(7200).optional().nullable(),
  workSeconds: z.number().int().min(0).max(3600).optional().nullable(),
  restSeconds: z.number().int().min(0).max(3600).optional().nullable(),
  setsPerRound: z.number().int().min(0).max(100).optional().nullable(),
  roundRestSeconds: z.number().int().min(0).max(3600).optional().nullable(),
  rounds: z.number().int().min(0).max(100).optional().nullable(),
  exercises: z.array(exSchema).min(1),
});

const bodySchema = z.object({
  name: z.string().min(1).max(100),
  sections: z.array(sectionSchema).min(1),
});

/** Create a freestyle session with typed sections. Library-only. */
export async function POST(request: Request) {
  try {
    const { error: authError, userId, db: supabase } = await authed();
    if (authError) return authError;

    const parsed = bodySchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid session", issues: parsed.error.flatten() }, { status: 422 });
    }

    // Resolve + validate every exercise against the active library (closed vocabulary).
    const ids = Array.from(new Set(parsed.data.sections.flatMap((s) => s.exercises.map((e) => e.libraryExerciseId))));
    const { data: libRows } = await supabase
      .from("LibraryExercise")
      .select("id, name")
      .in("id", ids.length ? ids : ["__none__"])
      .eq("isActive", true);
    const libName = new Map((libRows ?? []).map((r) => [r.id as string, r.name as string]));
    if (ids.some((id) => !libName.has(id))) {
      return NextResponse.json({ error: "One or more exercises are not in the active library." }, { status: 422 });
    }

    const { data: session, error: sErr } = await supabase
      .from("Session")
      .insert({ userId, isFreestyle: true, name: parsed.data.name.trim() })
      .select("id")
      .single();
    if (sErr || !session) return NextResponse.json({ error: sErr?.message ?? "Could not create session" }, { status: 500 });

    for (let i = 0; i < parsed.data.sections.length; i++) {
      const sec = parsed.data.sections[i];
      const { data: section, error: secErr } = await supabase
        .from("WorkoutSection")
        .insert({
          sessionId: session.id,
          name: sec.name.trim(),
          type: sec.type,
          timeCapSeconds: sec.timeCapSeconds ?? null,
          workSeconds: sec.workSeconds ?? null,
          restSeconds: sec.restSeconds ?? null,
          setsPerRound: sec.setsPerRound ?? null,
          roundRestSeconds: sec.roundRestSeconds ?? null,
          rounds: sec.rounds ?? null,
          order: i,
        })
        .select("id")
        .single();
      if (secErr || !section) return NextResponse.json({ error: secErr?.message ?? "Could not create section" }, { status: 500 });

      const rows = sec.exercises.map((e, j) => ({
        sessionId: session.id,
        sectionId: section.id,
        libraryExerciseId: e.libraryExerciseId,
        name: libName.get(e.libraryExerciseId) as string,
        sets: e.sets,
        reps: e.reps.trim(),
        loadTarget: e.loadTarget ?? null,
        restSeconds: e.restSeconds ?? null,
        order: j,
      }));
      const { error: exErr } = await supabase.from("Exercise").insert(rows);
      if (exErr) return NextResponse.json({ error: exErr.message }, { status: 500 });
    }

    return NextResponse.json({ sessionId: session.id }, { status: 201 });
  } catch (error) {
    console.error("POST /api/freestyle error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

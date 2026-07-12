import { authed } from "@/lib/api-auth";
import { NextResponse } from "next/server";
import { blockSchedule, nextMonday } from "@/lib/programs/schedule";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const { error: authError, userId, db: supabase } = await authed();
    if (authError) return authError;

    const body = await request.json();
    const action = body.action as "accept" | "reject";

    if (!["accept", "reject"].includes(action)) {
      return NextResponse.json({ error: "Invalid action" }, { status: 422 });
    }

    // Get the generation log
    const { data: gen } = await supabase
      .from("GenerationLog")
      .select("*")
      .eq("id", id)
      .eq("userId", userId)
      .single();

    if (!gen) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    if (action === "reject") {
      await supabase.from("GenerationLog").update({ status: "rejected" }).eq("id", id);
      return NextResponse.json({ status: "rejected" });
    }

    // Accept — create the program from the stored (enriched) draft.
    const parsed = JSON.parse(gen.rawResponse);

    // Layer 3: every exercise must resolve to an ACTIVE library entry. The name
    // is copied from the library (authoritative) — we never insert a raw name.
    const allExercises: { libraryExerciseId?: string }[] = parsed.sessions.flatMap(
      (s: { sections: { exercises: unknown[] }[] }) => s.sections.flatMap((sec) => sec.exercises)
    );
    const neededIds = Array.from(
      new Set(allExercises.map((e) => e.libraryExerciseId).filter((x): x is string => Boolean(x)))
    );
    const { data: libRows } = await supabase
      .from("LibraryExercise")
      .select("id, name")
      .in("id", neededIds.length ? neededIds : ["__none__"])
      .eq("isActive", true);
    const libName = new Map((libRows ?? []).map((r) => [r.id as string, r.name as string]));
    if (allExercises.some((e) => !e.libraryExerciseId || !libName.has(e.libraryExerciseId))) {
      return NextResponse.json(
        { error: "This draft references an exercise that is no longer in the active library. Nothing was created." },
        { status: 409 }
      );
    }

    const { data: program, error: programError } = await supabase
      .from("Program")
      .insert({
        userId: userId,
        name: parsed.name,
        description: parsed.progression
          ? `${parsed.description}\n\nProgression:\n${parsed.progression}`
          : parsed.description,
        isActive: true,
      })
      .select()
      .single();

    if (programError) {
      return NextResponse.json({ error: programError.message }, { status: 500 });
    }

    // Create sessions and exercises, capturing each session's id by order.
    const sessionIds: string[] = [];
    for (const [sessionIdx, session] of parsed.sessions.entries()) {
      const { data: dbSession } = await supabase
        .from("Session")
        .insert({ programId: program.id, name: session.name, order: sessionIdx })
        .select()
        .single();

      if (dbSession) {
        sessionIds[sessionIdx] = dbSession.id;
        let exOrder = 0;
        for (const [secIdx, sec] of (session.sections ?? []).entries()) {
          const { data: dbSection } = await supabase
            .from("WorkoutSection")
            .insert({
              sessionId: dbSession.id,
              name: sec.name,
              type: sec.type || "reps",
              timeCapSeconds: sec.timeCapSeconds || null,
              workSeconds: sec.workSeconds || null,
              restSeconds: sec.restBetweenRoundsSeconds || null,
              rounds: sec.rounds || null,
              order: secIdx,
            })
            .select()
            .single();
          for (const exercise of sec.exercises) {
            await supabase.from("Exercise").insert({
              sessionId: dbSession.id,
              sectionId: dbSection?.id ?? null,
              libraryExerciseId: exercise.libraryExerciseId,
              name: libName.get(exercise.libraryExerciseId) as string,
              sets: exercise.sets,
              warmupSets: exercise.warmupSets || 0,
              reps: exercise.reps,
              loadTarget: exercise.loadTarget || null,
              restSeconds: exercise.restSeconds || null,
              notes: exercise.notes || null,
              order: exOrder++,
            });
          }
        }
      }
    }

    // Auto-schedule the block onto the calendar with rest days, repeating each
    // week for the block duration.
    const blockWeeks = Math.min(Math.max(Number(parsed.blockWeeks) || 4, 1), 16);
    // Start from the user's LOCAL today (sent by the client) so the first Monday
    // is computed in their timezone, not the server's UTC day.
    const startFrom =
      typeof body.startDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.startDate)
        ? (() => { const [y, m, d] = body.startDate.split("-").map(Number); return new Date(y, m - 1, d); })()
        : new Date();
    const rows = blockSchedule(nextMonday(startFrom), blockWeeks, sessionIds.length)
      .filter((slot) => sessionIds[slot.sessionIndex])
      .map((slot) => ({ userId: userId, sessionId: sessionIds[slot.sessionIndex], date: slot.date }));
    if (rows.length > 0) {
      await supabase.from("ScheduledSession").insert(rows);
    }

    // Update generation log with accepted status and programId
    await supabase
      .from("GenerationLog")
      .update({ status: "accepted", programId: program.id })
      .eq("id", id);

    return NextResponse.json({ status: "accepted", programId: program.id });

  } catch {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
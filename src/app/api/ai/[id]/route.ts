import { createClient } from "@/lib/supabase/server";
import { NextResponse } from "next/server";
import { blockSchedule, nextMonday } from "@/lib/programs/schedule";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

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
      .eq("userId", user.id)
      .single();

    if (!gen) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    if (action === "reject") {
      await supabase.from("GenerationLog").update({ status: "rejected" }).eq("id", id);
      return NextResponse.json({ status: "rejected" });
    }

    // Accept — create the program from the raw response
    const parsed = JSON.parse(gen.rawResponse);

    const { data: program, error: programError } = await supabase
      .from("Program")
      .insert({
        userId: user.id,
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
        for (const [exIdx, exercise] of session.exercises.entries()) {
          await supabase.from("Exercise").insert({
            sessionId: dbSession.id,
            name: exercise.name,
            sets: exercise.sets,
            reps: exercise.reps,
            loadTarget: exercise.loadTarget || null,
            notes: exercise.notes || null,
            order: exIdx,
          });
        }
      }
    }

    // Auto-schedule the block onto the calendar with rest days, repeating each
    // week for the block duration.
    const blockWeeks = Math.min(Math.max(Number(parsed.blockWeeks) || 4, 1), 16);
    const rows = blockSchedule(nextMonday(new Date()), blockWeeks, sessionIds.length)
      .filter((slot) => sessionIds[slot.sessionIndex])
      .map((slot) => ({ userId: user.id, sessionId: sessionIds[slot.sessionIndex], date: slot.date }));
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
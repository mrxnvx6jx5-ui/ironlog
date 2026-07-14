import { authed } from "@/lib/api-auth";
import { NextResponse } from "next/server";
import { z } from "zod";

type RawScheduled = {
  id: string;
  date: string;
  sessionId: string;
  session: {
    name: string;
    program: { name: string; isArchived: boolean; completedAt: string | null } | null;
  } | null;
};

export async function GET() {
  try {
    const { error: authError, userId, db: supabase } = await authed();
    if (authError) return authError;

    const { data, error } = await supabase
      .from("ScheduledSession")
      .select(`id, date, sessionId, session:Session(name, program:Program(name, isArchived, completedAt))`)
      .eq("userId", userId)
      .order("date", { ascending: true });

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    // A scheduled session counts as "completed" when a WorkoutLog exists for the
    // same session on the same calendar day. Keyed by sessionId|YYYY-MM-DD so a
    // weekly-repeating session only marks the day it was actually done.
    const { data: logs } = await supabase
      .from("WorkoutLog")
      .select("sessionId, date")
      .eq("userId", userId);
    const doneKeys = new Set(
      (logs ?? []).map((l: { sessionId: string; date: string }) => `${l.sessionId}|${String(l.date).slice(0, 10)}`),
    );

    // Only show sessions from live programs — archived/completed programs drop
    // off the calendar.
    const scheduled = ((data ?? []) as unknown as RawScheduled[])
      .filter((r) => r.session?.program && !r.session.program.isArchived && !r.session.program.completedAt)
      .map((r) => ({
        id: r.id,
        date: r.date, // YYYY-MM-DD
        sessionId: r.sessionId,
        sessionName: r.session?.name ?? "Session",
        programName: r.session?.program?.name ?? null,
        completed: doneKeys.has(`${r.sessionId}|${r.date}`),
      }));

    return NextResponse.json({ scheduled });
  } catch (error) {
    console.error("GET /api/schedule error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

const createSchema = z.object({
  sessionId: z.string().uuid(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "date must be YYYY-MM-DD"),
});

export async function POST(request: Request) {
  try {
    const { error: authError, userId, db: supabase } = await authed();
    if (authError) return authError;

    const parsed = createSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid request" }, { status: 422 });
    }
    const { sessionId, date } = parsed.data;

    // Ownership: the session's program must belong to this user.
    const { data: owned } = await supabase
      .from("Session")
      .select("id, program:Program!inner(userId)")
      .eq("id", sessionId)
      .eq("program.userId", userId)
      .maybeSingle();
    if (!owned) {
      return NextResponse.json({ error: "Session not found" }, { status: 404 });
    }

    const { data: created, error } = await supabase
      .from("ScheduledSession")
      .insert({ userId: userId, sessionId, date })
      .select("id, date, sessionId")
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    console.error("POST /api/schedule error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

const patchSchema = z.object({
  id: z.string().uuid(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "date must be YYYY-MM-DD"),
});

/** Move a scheduled session to another day (calendar reorder). */
export async function PATCH(request: Request) {
  try {
    const { error: authError, userId, db: supabase } = await authed();
    if (authError) return authError;

    const parsed = patchSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid request" }, { status: 422 });
    }
    const { id, date } = parsed.data;

    const { data, error } = await supabase
      .from("ScheduledSession")
      .update({ date })
      .eq("id", id)
      .eq("userId", userId)
      .select("id, date, sessionId")
      .maybeSingle();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (!data) return NextResponse.json({ error: "Not found" }, { status: 404 });

    return NextResponse.json(data);
  } catch (error) {
    console.error("PATCH /api/schedule error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

const deleteSchema = z.object({ id: z.string().uuid() });

export async function DELETE(request: Request) {
  try {
    const { error: authError, userId, db: supabase } = await authed();
    if (authError) return authError;

    const parsed = deleteSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid request" }, { status: 422 });
    }

    const { error } = await supabase
      .from("ScheduledSession")
      .delete()
      .eq("id", parsed.data.id)
      .eq("userId", userId);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    return NextResponse.json({ deleted: true });
  } catch (error) {
    console.error("DELETE /api/schedule error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

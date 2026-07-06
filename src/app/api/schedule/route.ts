import { createClient } from "@/lib/supabase/server";
import { NextResponse } from "next/server";
import { z } from "zod";

type RawScheduled = {
  id: string;
  date: string;
  sessionId: string;
  session: {
    name: string;
    program: { name: string; isArchived: boolean } | null;
  } | null;
};

export async function GET() {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { data, error } = await supabase
      .from("ScheduledSession")
      .select(`id, date, sessionId, session:Session(name, program:Program(name, isArchived))`)
      .eq("userId", user.id)
      .order("date", { ascending: true });

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    const scheduled = ((data ?? []) as unknown as RawScheduled[]).map((r) => ({
      id: r.id,
      date: r.date, // YYYY-MM-DD
      sessionId: r.sessionId,
      sessionName: r.session?.name ?? "Session",
      programName: r.session?.program?.name ?? null,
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
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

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
      .eq("program.userId", user.id)
      .maybeSingle();
    if (!owned) {
      return NextResponse.json({ error: "Session not found" }, { status: 404 });
    }

    const { data: created, error } = await supabase
      .from("ScheduledSession")
      .insert({ userId: user.id, sessionId, date })
      .select("id, date, sessionId")
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    console.error("POST /api/schedule error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

const deleteSchema = z.object({ id: z.string().uuid() });

export async function DELETE(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const parsed = deleteSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid request" }, { status: 422 });
    }

    const { error } = await supabase
      .from("ScheduledSession")
      .delete()
      .eq("id", parsed.data.id)
      .eq("userId", user.id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    return NextResponse.json({ deleted: true });
  } catch (error) {
    console.error("DELETE /api/schedule error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

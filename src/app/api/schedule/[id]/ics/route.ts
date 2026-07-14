import { authed } from "@/lib/api-auth";
import { NextResponse } from "next/server";
import { buildWorkoutSummary, type SummarySection, type SummaryExercise } from "@/lib/programs/workout-summary";
import { buildIcs } from "@/lib/calendar/ics";

type ScheduledRow = {
  id: string;
  date: string;
  session: {
    name: string;
    program: { name: string } | null;
    sections: SummarySection[] | null;
    exercises: SummaryExercise[] | null;
  } | null;
};

/** A safe, lowercase filename slug (falls back to "session"). */
function slugify(name: string): string {
  const s = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return s || "session";
}

/**
 * Download a scheduled session as an .ics calendar event so the user can add it
 * to Apple / Google / Outlook calendars. Title = session (+ program) name; the
 * body carries a plain-text workout summary. All-day event on the planned date.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const { error: authError, userId, db: supabase } = await authed();
    if (authError) return authError;

    const { data, error } = await supabase
      .from("ScheduledSession")
      .select(
        `id, date, session:Session(name, program:Program(name), sections:WorkoutSection(*), exercises:Exercise(*))`,
      )
      .eq("id", id)
      .eq("userId", userId)
      .maybeSingle();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    const row = data as unknown as ScheduledRow | null;
    if (!row || !row.session) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const session = row.session;
    const title = session.program?.name
      ? `${session.name} — ${session.program.name}`
      : session.name;
    const summary = buildWorkoutSummary(session.sections ?? [], session.exercises ?? []);
    const description = summary ? `${session.name}\n\n${summary}` : session.name;

    // The date column is a DATE; Supabase returns "YYYY-MM-DD" (guard for ISO).
    const date = row.date.slice(0, 10);
    const dtstamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");

    const ics = buildIcs({ uid: `${row.id}@ironlog`, title, description, date, dtstamp });

    return new NextResponse(ics, {
      status: 200,
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": `attachment; filename="${slugify(session.name)}.ics"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("GET /api/schedule/[id]/ics error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

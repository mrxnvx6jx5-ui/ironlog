import { NextResponse } from "next/server";
import { authedRoute, badRequest, serverError } from "@/lib/api-route";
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
export const GET = authedRoute<{ id: string }>(async ({ userId, db, params }) => {
  const { data, error } = await db
    .from("ScheduledSession")
    .select(
      `id, date, session:Session(name, program:Program(name), sections:WorkoutSection(*), exercises:Exercise(*))`,
    )
    .eq("id", params.id)
    .eq("userId", userId)
    .maybeSingle();

  if (error) return serverError(error.message);
  const row = data as unknown as ScheduledRow | null;
  if (!row || !row.session) return badRequest("Not found", 404);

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
});

import { NextResponse } from "next/server";
import { authedRoute, serverError } from "@/lib/api-route";
import { buildWorkoutSummary, type SummarySection, type SummaryExercise } from "@/lib/programs/workout-summary";
import { buildIcsFeed, type CalendarEvent } from "@/lib/calendar/ics";

type ScheduledRow = {
  id: string;
  date: string;
  session: {
    name: string;
    program: { name: string; isArchived: boolean; completedAt: string | null } | null;
    sections: SummarySection[] | null;
    exercises: SummaryExercise[] | null;
  } | null;
};

/**
 * Download the user's entire schedule as a single .ics file — one all-day
 * VEVENT per planned session — so they can import every gym session into
 * Apple / Google / Outlook in one step. Mirrors the per-session route
 * (/api/schedule/[id]/ics) but batches every live-program session.
 */
export const GET = authedRoute(async ({ userId, db }) => {
  const { data, error } = await db
    .from("ScheduledSession")
    .select(
      `id, date, session:Session(name, program:Program(name, isArchived, completedAt), sections:WorkoutSection(*), exercises:Exercise(*))`,
    )
    .eq("userId", userId)
    .order("date", { ascending: true });

  if (error) return serverError(error.message);

  // One shared dtstamp keeps the export deterministic across all events.
  const dtstamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");

  // Only export sessions from live programs (archived/completed drop off the
  // calendar), matching what the calendar screen shows.
  const events: CalendarEvent[] = ((data ?? []) as unknown as ScheduledRow[])
    .filter((row) => row.session?.program && !row.session.program.isArchived && !row.session.program.completedAt)
    .map((row) => {
      const session = row.session!;
      const title = session.program?.name ? `${session.name} — ${session.program.name}` : session.name;
      const summary = buildWorkoutSummary(session.sections ?? [], session.exercises ?? []);
      return {
        uid: `${row.id}@ironlog`,
        title,
        description: summary ? `${session.name}\n\n${summary}` : session.name,
        date: row.date.slice(0, 10), // DATE column → "YYYY-MM-DD"
        dtstamp,
      };
    });

  const filename = `ironlog-schedule-${dtstamp.slice(0, 8)}.ics`;

  return new NextResponse(buildIcsFeed(events), {
    status: 200,
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
});

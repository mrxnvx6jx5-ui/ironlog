import { NextResponse } from "next/server";
import { authedRoute, badRequest, serverError } from "@/lib/api-route";
import { localDayKey, safeTimeZone } from "@/lib/schedule/completion";
import { focusForDate, progressionFromDescription, weeksForProgram } from "@/lib/programs/week-focus";
import { upcomingWeeks, weeklyPlanFor } from "@/lib/programs/weekly-plan";
import {
  buildAdherenceSeries,
  summarise,
  type LoggedSet,
  type Prescription,
  type ScheduledOccurrence,
} from "@/lib/progress/adherence";

type ExerciseRow = {
  id: string;
  name: string;
  sets: number | null;
  reps: string | null;
  loadTarget: number | null;
  restSeconds: number | null;
  role: string | null;
  session: {
    id: string;
    name: string;
    program: { id: string; name: string; description: string | null; weekFocus: unknown } | null;
  } | null;
};

type SetRow = {
  reps: number | null;
  load: number | null;
  exercise: { name: string } | null;
  workoutLog: { sessionId: string; date: string } | null;
};

/**
 * Programmed vs completed for one exercise.
 *
 * Three reads, all scoped to the athlete: what is prescribed, when those
 * sessions are planned, and what was actually logged. The comparison itself is
 * pure and lives in lib/progress/adherence.
 */
export const GET = authedRoute<{ name: string }>(async ({ userId, db, request, params }) => {
  const name = decodeURIComponent(params.name ?? "").trim();
  if (!name) return badRequest("An exercise name is required");

  const tz = safeTimeZone(new URL(request.url).searchParams.get("tz"));

  const { data: exRows, error: exErr } = await db
    .from("Exercise")
    .select(
      "id, name, sets, reps, loadTarget, restSeconds, role, session:Session!inner(id, name, program:Program!inner(id, name, description, \"weekFocus\", isArchived, userId))",
    )
    .eq("name", name)
    .eq("session.program.userId", userId)
    .eq("session.program.isArchived", false)
    .eq("ephemeral", false);

  if (exErr) return serverError(exErr.message);

  const prescriptions: Prescription[] = ((exRows ?? []) as unknown as ExerciseRow[])
    .filter((r) => r.session)
    .map((r) => ({
      sessionId: r.session!.id,
      sessionName: r.session!.name,
      programName: r.session!.program?.name ?? null,
      sets: r.sets ?? 0,
      reps: r.reps ?? "",
      loadTarget: r.loadTarget,
      restSeconds: r.restSeconds,
      role: r.role,
    }));

  // Not programmed anywhere live — an empty series, not an error. The screen
  // says so, which is more useful than a 404 for an exercise that exists.
  if (prescriptions.length === 0) {
    return NextResponse.json({
      name,
      prescriptions: [],
      series: [],
      summary: summarise([]),
      coming: [],
    });
  }

  const sessionIds = Array.from(new Set(prescriptions.map((p) => p.sessionId)));

  const [{ data: schedRows, error: schedErr }, { data: setRows, error: setErr }] = await Promise.all([
    db.from("ScheduledSession").select("sessionId, date").eq("userId", userId).in("sessionId", sessionIds),
    db
      .from("SetLog")
      .select("reps, load, exercise:Exercise!inner(name), workoutLog:WorkoutLog!inner(sessionId, date, userId)")
      // Adherence counts working sets against the prescription; warm-ups are
      // not part of what was programmed.
      .eq("warmup", false)
      .eq("workoutLog.userId", userId)
      .eq("exercise.name", name),
  ]);

  if (schedErr) return serverError(schedErr.message);
  if (setErr) return serverError(setErr.message);

  const occurrences: ScheduledOccurrence[] = ((schedRows ?? []) as ScheduledOccurrence[]).map((r) => ({
    sessionId: r.sessionId,
    date: String(r.date).slice(0, 10),
  }));

  const logged: LoggedSet[] = ((setRows ?? []) as unknown as SetRow[])
    .filter((r) => r.workoutLog)
    .map((r) => ({
      sessionId: r.workoutLog!.sessionId,
      timestamp: r.workoutLog!.date,
      reps: r.reps ?? 0,
      load: r.load ?? 0,
    }));

  // Today in the athlete's zone, so a session scheduled for later this week
  // isn't counted as already missed.
  const todayKey = localDayKey(new Date().toISOString(), tz);

  // The week-by-week load ladder for this lift. The standing loadTarget on
  // the Exercise row is a single number and cannot express "122.5kg then
  // 127.5kg then a deload at 97.5kg" — that schedule only exists in the
  // progression plan, so it is read from there and fed into the series
  // below (where it overrides the standing load week-by-week) as well as
  // the "coming weeks" panel.
  //
  // Extracted first: passing the whole description could let the
  // "Progression:" heading itself be read as a lift.
  const program = ((exRows ?? []) as unknown as ExerciseRow[])[0]?.session?.program ?? null;
  const ladder = weeklyPlanFor(name, progressionFromDescription(program?.description));
  const series = buildAdherenceSeries(prescriptions, occurrences, logged, tz, todayKey, ladder);

  const blockStart = occurrences.length > 0
    ? occurrences.map((o) => o.date).sort()[0]
    : null;
  const currentWeek = blockStart
    ? focusForDate(todayKey, blockStart, weeksForProgram(program?.weekFocus, program?.description))?.week ?? null
    : null;
  const weeks = weeksForProgram(program?.weekFocus, program?.description);
  const coming = upcomingWeeks(ladder, currentWeek).map((w) => ({
    ...w,
    focus: weeks.find((f) => f.week === w.week)?.label ?? null,
  }));

  return NextResponse.json({ name, prescriptions, series, summary: summarise(series), coming });
});

import { NextResponse } from "next/server";
import { authedRoute, badRequest, serverError } from "@/lib/api-route";
import { localDayKey, safeTimeZone } from "@/lib/schedule/completion";
import { weeksForProgram } from "@/lib/programs/week-focus";
import { blockProgress } from "@/lib/programs/block-progress";
import { joinedExerciseName, type JoinedExercise } from "@/lib/programs/strength-summary";
import {
  averageFeedback,
  buildProgramScheduleRows,
  newPersonalBests,
  programBlockStart,
  programStatus,
  programWeekInfo,
  summariseProgramTotals,
  summaryAsOfDate,
  type FeedbackRow,
  type ProgramWorkout,
} from "@/lib/programs/program-summary";
import type { HistorySet, HistoryWorkout } from "@/lib/history/stats";

/**
 * Key metrics for one program: what it adds up to so far, and — while it's
 * still on the calendar — what's left of it. Works the same for a program
 * being trained right now, one just marked complete, and one archived months
 * ago; see lib/programs/program-summary for why those need different data to
 * answer the same question.
 */

type ProgramRow = {
  id: string;
  name: string;
  description: string | null;
  goal: string | null;
  isActive: boolean;
  isArchived: boolean;
  completedAt: string | null;
  createdAt: string;
  weekFocus: unknown;
  sessions: Array<{ id: string; name: string }> | null;
};

type SetRow = { reps: number | null; load: number | null; warmup: boolean | null; exercise: JoinedExercise };
type FeedbackJoin = FeedbackRow[] | FeedbackRow | null;
type WorkoutRow = {
  id: string;
  date: string;
  sessionId: string;
  durationSeconds: number | null;
  sets: SetRow[] | null;
  feedback: FeedbackJoin;
};
type PriorWorkoutRow = { id: string; date: string; sets: SetRow[] | null };

/** Working sets only — see program-summary.ts on why this is a JS filter,
 *  not a query one. */
function toHistorySet(rows: SetRow[] | null | undefined): HistorySet[] {
  return (rows ?? [])
    .filter((s) => !s.warmup)
    .map((s) => ({
      exerciseName: joinedExerciseName(s.exercise) ?? "",
      setNumber: 0,
      reps: s.reps ?? 0,
      load: s.load ?? 0,
      rpe: null,
    }))
    .filter((s) => s.exerciseName !== "");
}

export const GET = authedRoute<{ id: string }>(async ({ userId, db, request, params }) => {
  const tz = safeTimeZone(new URL(request.url).searchParams.get("tz"));

  const { data: program, error: programErr } = await db
    .from("Program")
    .select(
      `id, name, description, goal, isActive, isArchived, completedAt, createdAt, "weekFocus",
       sessions:Session(id, name)`,
    )
    .eq("id", params.id)
    .eq("userId", userId)
    .maybeSingle();
  if (programErr) return serverError(programErr.message);
  // Scoped by userId in the query above, so this is also the wrong-owner
  // case — a 404 either way, same as the rest of the program routes.
  if (!program) return badRequest("Program not found", 404);

  const row = program as unknown as ProgramRow;
  const sessions = row.sessions ?? [];
  const sessionIds = sessions.map((s) => s.id);
  const status = programStatus(row);
  const todayKey = localDayKey(new Date().toISOString(), tz);

  const base = {
    id: row.id,
    name: row.name,
    description: row.description,
    goal: row.goal,
    status,
    createdAt: row.createdAt,
    completedAt: row.completedAt,
    sessionsInProgram: sessions.length,
  };

  // No sessions defined yet — nothing has been trained, and nothing can be
  // due either. Every downstream query is keyed on sessionIds, so this is
  // the one shape that has to be built by hand rather than degrading through
  // empty arrays.
  if (sessionIds.length === 0) {
    return NextResponse.json({
      ...base,
      week: null, totalWeeks: null, focus: null, focusDetail: null,
      block: null,
      totals: summariseProgramTotals([]),
      newPBs: [],
      feedback: null,
    });
  }

  // Three independent reads: what's still scheduled for this program (empty
  // for anything completed or archived — see program-summary.ts), what was
  // actually trained against it, and the athlete's history from BEFORE the
  // block started, which is what "a new best" is measured against. Issued
  // together — three round trips to Singapore run as one.
  const [{ data: scheduledRows, error: schedErr }, { data: workoutRows, error: workErr }, { data: priorRows, error: priorErr }] =
    await Promise.all([
      db
        .from("ScheduledSession")
        .select("id, sessionId, date")
        .eq("userId", userId)
        .in("sessionId", sessionIds),
      db
        .from("WorkoutLog")
        .select(
          `id, date, "sessionId", "durationSeconds",
           sets:SetLog(reps, load, warmup, exercise:Exercise(name)),
           feedback:TrainingFeedback(energyLevel, sleepQuality, soreness, motivation, perceivedDifficulty)`,
        )
        .eq("userId", userId)
        .in("sessionId", sessionIds),
      db
        .from("WorkoutLog")
        .select(`id, date, sets:SetLog(reps, load, warmup, exercise:Exercise(name))`)
        .eq("userId", userId)
        .lt("date", row.createdAt),
    ]);
  if (schedErr) return serverError(schedErr.message);
  if (workErr) return serverError(workErr.message);
  if (priorErr) return serverError(priorErr.message);

  const workouts = (workoutRows ?? []) as unknown as WorkoutRow[];
  const scheduled = (scheduledRows ?? []) as Array<{ id: string; sessionId: string; date: string }>;

  const blockWorkouts: ProgramWorkout[] = workouts.map((w) => ({
    id: w.id,
    date: w.date,
    notes: null,
    sessionName: null,
    feedback: null,
    durationSeconds: w.durationSeconds,
    sets: toHistorySet(w.sets),
  }));

  const priorWorkouts: HistoryWorkout[] = ((priorRows ?? []) as unknown as PriorWorkoutRow[]).map((w) => ({
    id: w.id,
    date: w.date,
    notes: null,
    sessionName: null,
    feedback: null,
    sets: toHistorySet(w.sets),
  }));

  const totals = summariseProgramTotals(blockWorkouts);
  const blockStartKey = programBlockStart(
    scheduled.map((s) => s.date),
    workouts.map((w) => w.date),
    row.createdAt,
  );
  const weeks = weeksForProgram(row.weekFocus, row.description);
  const asOfKey = summaryAsOfDate(status, row.completedAt, totals.lastTrainedDate, todayKey);
  const weekInfo = programWeekInfo(asOfKey, blockStartKey, weeks);

  const scheduleRows = buildProgramScheduleRows(
    row.name,
    new Map(sessions.map((s) => [s.id, s.name])),
    scheduled,
    workouts.map((w) => ({ sessionId: w.sessionId, date: w.date })),
    tz,
    weeks,
    blockStartKey,
  );
  const block = scheduleRows.length > 0 ? blockProgress(scheduleRows, todayKey, { limit: 6 }) : null;

  const newPBs = newPersonalBests(blockWorkouts, priorWorkouts).slice(0, 8);

  const feedbackRows: FeedbackRow[] = workouts
    .map((w) => (Array.isArray(w.feedback) ? w.feedback[0] : w.feedback))
    .filter((f): f is FeedbackRow => !!f);

  return NextResponse.json({
    ...base,
    week: weekInfo.week,
    totalWeeks: weekInfo.totalWeeks,
    focus: weekInfo.focus,
    focusDetail: weekInfo.detail,
    block,
    totals,
    newPBs,
    feedback: averageFeedback(feedbackRows),
  });
});

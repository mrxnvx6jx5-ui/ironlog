/**
 * The program-level view: what a block adds up to, whether it's still running
 * or long since put away.
 *
 * Everything else in lib/programs answers "what's next" — this answers "what
 * happened". Two things make that harder than it looks:
 *
 * - Completing or archiving a program deletes its ScheduledSession rows (see
 *   PATCH /api/programs/[id]) — the calendar has no use for a dead block's
 *   slots. So a finished program can't be measured against its own schedule
 *   the way an active one can; what survives is the WorkoutLog history, which
 *   is never deleted short of the program itself being deleted. Every figure
 *   here is built to degrade to that — a completed block still reports its
 *   totals, it just can't say "3 of 4 sessions this week" once the week no
 *   longer exists anywhere.
 * - A block's week count is usually anchored to its earliest scheduled day
 *   (see lib/programs/week-focus), which is exactly the thing that disappears.
 *   `programBlockStart` widens the anchor to "earliest scheduled OR logged
 *   day", so a completed program keeps a week count derived from when it was
 *   actually trained rather than losing it the moment it's marked done.
 *
 * Pure throughout — the route does the joins, this does the arithmetic — so a
 * completed, an archived and a mid-block program can each be exercised without
 * a database.
 */

import { aggregateExercisePBs, round1, type HistoryWorkout } from "@/lib/history/stats";
import { focusForDate, weekNumberFor, type WeekFocus } from "@/lib/programs/week-focus";
import { completionKeys, isCompleted } from "@/lib/schedule/completion";
import type { ScheduledRow } from "@/lib/programs/block-progress";

/**
 * The program's lifecycle, read off the three columns that encode it.
 *
 * `isActive` and `isArchived` are independent flags rather than an enum (see
 * prisma/schema.prisma), so "inactive" is not the same thing as "archived" —
 * it is every program that was created but never set active, same as one that
 * was trained and marked complete. Centralised here so the summary page, and
 * anything else that needs to ask, read the same four states off the same
 * three columns.
 */
export type ProgramStatus = "active" | "completed" | "archived" | "inactive";

export function programStatus(p: {
  isActive: boolean;
  isArchived: boolean;
  completedAt: string | null;
}): ProgramStatus {
  if (p.isArchived) return "archived";
  if (p.completedAt) return "completed";
  return p.isActive ? "active" : "inactive";
}

/** The earliest YYYY-MM-DD among a set of dates (full timestamps are sliced), or null. */
export function earliestDate(dates: Array<string | null | undefined>): string | null {
  let earliest: string | null = null;
  for (const raw of dates) {
    if (!raw) continue;
    const day = raw.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
    if (!earliest || day < earliest) earliest = day;
  }
  return earliest;
}

/**
 * The day a block's week count is measured from.
 *
 * Prefers the earliest day anything was actually scheduled or logged against
 * the program's sessions — that is when the block genuinely started, and it
 * survives a program being completed or archived (which only ever deletes
 * ScheduledSession rows; WorkoutLog rows are permanent). `createdAt` is the
 * fallback for a program nothing has touched yet.
 */
export function programBlockStart(
  scheduledDates: Array<string | null | undefined>,
  loggedDates: Array<string | null | undefined>,
  createdAt: string,
): string {
  return earliestDate([...scheduledDates, ...loggedDates]) ?? createdAt.slice(0, 10);
}

/**
 * The date a block's week label should be read as of: today while it's
 * running, the day it was marked done once it isn't, and — for a program
 * archived without ever being marked complete — the last day it was actually
 * trained, so a week count still means something rather than freezing on
 * whatever day the archive button happened to be pressed.
 */
export function summaryAsOfDate(
  status: ProgramStatus,
  completedAt: string | null,
  lastTrainedDate: string | null,
  todayKey: string,
): string {
  if (completedAt) return completedAt.slice(0, 10);
  if (status === "active" || status === "inactive") return todayKey;
  return lastTrainedDate ?? todayKey;
}

export type ProgramWeekInfo = {
  week: number | null;
  totalWeeks: number | null;
  focus: string | null;
  detail: string | null;
};

/**
 * Where a block is, week-wise — with a label when the program declared one,
 * a bare week count when it didn't (most hand-built programs never write a
 * progression plan), and null throughout for a date before the block began.
 */
export function programWeekInfo(asOfKey: string, blockStartKey: string, weeks: WeekFocus[]): ProgramWeekInfo {
  if (weeks.length > 0) {
    const focus = focusForDate(asOfKey, blockStartKey, weeks);
    if (focus) return { week: focus.week, totalWeeks: focus.totalWeeks, focus: focus.label, detail: focus.detail };
  }
  const week = weekNumberFor(asOfKey, blockStartKey);
  return { week, totalWeeks: null, focus: null, detail: null };
}

/**
 * Rebuild the calendar's own row shape for one program, scoped to what is
 * still on the calendar for it — empty for a completed or archived program,
 * same as /api/schedule would return.
 *
 * Mirrors that route's join rather than importing it (a route isn't
 * importable), so `blockProgress` — already built and tested against exactly
 * this shape — can be reused unchanged for the "still to come" half of the
 * summary.
 */
export function buildProgramScheduleRows(
  programName: string | null,
  sessionNames: Map<string, string>,
  scheduled: Array<{ id: string; sessionId: string; date: string }>,
  logged: Array<{ sessionId: string; date: string }>,
  timeZone: string | null,
  weeks: WeekFocus[],
  blockStartKey: string,
): ScheduledRow[] {
  const doneKeys = completionKeys(logged, timeZone);
  return scheduled
    .filter((s) => sessionNames.has(s.sessionId))
    .map((s) => {
      const day = String(s.date).slice(0, 10);
      const focus = focusForDate(day, blockStartKey, weeks);
      return {
        id: s.id,
        date: day,
        sessionId: s.sessionId,
        sessionName: sessionNames.get(s.sessionId) ?? "Session",
        programName,
        completed: isCompleted(doneKeys, s.sessionId, day),
        week: focus?.week ?? weekNumberFor(day, blockStartKey),
        totalWeeks: focus?.totalWeeks ?? null,
        focus: focus?.label ?? null,
      };
    });
}

/** One WorkoutLog, shaped for the summary: history's fields, plus how long it took. */
export type ProgramWorkout = HistoryWorkout & { durationSeconds: number | null };

export type ProgramTotals = {
  sessionsTrained: number;
  /** Working sets — warm-ups carry no volume and aren't counted (see
   *  SetLog.warmup in prisma/schema.prisma). */
  totalSets: number;
  totalVolume: number;
  totalDurationSeconds: number;
  distinctExercises: number;
  firstTrainedDate: string | null;
  lastTrainedDate: string | null;
};

/**
 * Add up what actually happened. `workouts` should already be working-sets
 * only — the caller filters warm-ups out while mapping the rows, the same way
 * every other reader of SetLog does (a query-level filter would turn the join
 * into an inner one and silently drop any session logged with no working set).
 */
export function summariseProgramTotals(workouts: ProgramWorkout[]): ProgramTotals {
  let totalSets = 0;
  let totalVolume = 0;
  let totalDurationSeconds = 0;
  let firstTrainedDate: string | null = null;
  let lastTrainedDate: string | null = null;
  const exerciseNames = new Set<string>();

  for (const w of workouts) {
    totalDurationSeconds += Math.max(0, w.durationSeconds ?? 0);
    const day = w.date.slice(0, 10);
    if (!firstTrainedDate || day < firstTrainedDate) firstTrainedDate = day;
    if (!lastTrainedDate || day > lastTrainedDate) lastTrainedDate = day;
    for (const s of w.sets) {
      totalSets += 1;
      totalVolume += s.reps * s.load;
      if (s.exerciseName) exerciseNames.add(s.exerciseName);
    }
  }

  return {
    sessionsTrained: workouts.length,
    totalSets,
    totalVolume: Math.round(totalVolume),
    totalDurationSeconds,
    distinctExercises: exerciseNames.size,
    firstTrainedDate,
    lastTrainedDate,
  };
}

/** Seconds of total training time as "12h 40m" / "45m" / "0m" — a block runs
 *  to tens of hours, where formatTime's m:ss reads as a countdown clock. */
export function formatTrainingTime(totalSeconds: number): string {
  const total = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(total / 3600);
  const m = Math.round((total % 3600) / 60);
  if (h === 0) return `${m}m`;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

export type NewPersonalBest = {
  exerciseName: string;
  /** 0 when the exercise has no history before the block — everything lifted
   *  in it is, trivially, a new best, and 0 says so without a fake baseline. */
  priorBest1RM: number;
  blockBest1RM: number;
  blockHeaviestLoad: number;
};

/**
 * Exercises the block itself pushed past the athlete's standing best —
 * "new", not merely "heavy". An exercise trained hard but already at its
 * ceiling from an earlier block doesn't belong on this list; one that broke
 * through mid-block does.
 *
 * `priorWorkouts` is deliberately not scoped to this program: a PB is a PB
 * against the athlete's whole history, wherever it was set before, not just
 * against what this program happens to have on record.
 */
export function newPersonalBests(
  blockWorkouts: HistoryWorkout[],
  priorWorkouts: HistoryWorkout[],
): NewPersonalBest[] {
  const priorByName = new Map(aggregateExercisePBs(priorWorkouts).map((pb) => [pb.name, pb.best1RM]));

  return aggregateExercisePBs(blockWorkouts)
    .map((pb): NewPersonalBest => ({
      exerciseName: pb.name,
      priorBest1RM: priorByName.get(pb.name) ?? 0,
      blockBest1RM: pb.best1RM,
      blockHeaviestLoad: pb.heaviestLoad,
    }))
    .filter((pb) => pb.blockBest1RM > pb.priorBest1RM)
    .sort((a, b) => b.blockBest1RM - a.blockBest1RM || a.exerciseName.localeCompare(b.exerciseName));
}

export type FeedbackRow = {
  energyLevel: number | null;
  sleepQuality: number | null;
  soreness: number | null;
  motivation: number | null;
  perceivedDifficulty: number | null;
};

export type FeedbackAverages = {
  count: number;
  avgEnergy: number | null;
  avgSleep: number | null;
  avgSoreness: number | null;
  avgMotivation: number | null;
  avgDifficulty: number | null;
};

/** Averaged per field independently, so one athlete skipping the sleep
 *  question on half their check-ins doesn't drag every other average down
 *  with it. Null when the block has no feedback at all — nothing to average,
 *  not a zero. */
export function averageFeedback(rows: FeedbackRow[]): FeedbackAverages | null {
  if (rows.length === 0) return null;

  const avg = (pick: (r: FeedbackRow) => number | null): number | null => {
    const values = rows.map(pick).filter((v): v is number => typeof v === "number");
    return values.length > 0 ? round1(values.reduce((a, b) => a + b, 0) / values.length) : null;
  };

  return {
    count: rows.length,
    avgEnergy: avg((r) => r.energyLevel),
    avgSleep: avg((r) => r.sleepQuality),
    avgSoreness: avg((r) => r.soreness),
    avgMotivation: avg((r) => r.motivation),
    avgDifficulty: avg((r) => r.perceivedDifficulty),
  };
}

/**
 * Programmed vs completed, per exercise.
 *
 * Answers the question the history screens can't: not "how strong am I", but
 * "am I actually doing the work that was written down". Those diverge quietly —
 * an athlete can hold their numbers while dropping a third of their accessory
 * volume, and nothing in a PB table shows it.
 *
 * Everything here is pure so the aggregation can be tested without a database.
 * The date matching reuses lib/schedule/completion, so a session logged at
 * 6am in UTC+10 counts against the day it was scheduled — the same bug that
 * made the calendar show finished sessions as outstanding.
 */

import { localDayKey } from "@/lib/schedule/completion";

/** A prescription: one Exercise row inside a programmed session. */
export type Prescription = {
  sessionId: string;
  sessionName: string;
  programName: string | null;
  sets: number;
  reps: string;
  loadTarget: number | null;
  restSeconds: number | null;
  role: string | null;
};

/** A planned occurrence of a session on the calendar. */
export type ScheduledOccurrence = { sessionId: string; date: string };

/** One logged set, with the day and session it belongs to. */
export type LoggedSet = {
  sessionId: string;
  /** UTC timestamp from WorkoutLog.date. */
  timestamp: string;
  reps: number;
  load: number;
};

/** One bar: a planned occurrence and what was actually done against it. */
export type AdherencePoint = {
  date: string;
  sessionName: string;
  programmedSets: number;
  completedSets: number;
  /** Completed beyond what was programmed — extra work, not a shortfall. */
  extraSets: number;
  /** Programmed but not done. */
  missedSets: number;
  programmedVolume: number;
  completedVolume: number;
  /** Scheduled later than today — not yet due, so not a shortfall. */
  isUpcoming: boolean;
};

export type AdherenceSummary = {
  programmedSets: number;
  completedSets: number;
  /** Completed ÷ programmed, as a percentage. Null when nothing was due yet. */
  adherencePct: number | null;
  sessionsPlanned: number;
  sessionsTrained: number;
  /** Occurrences still ahead, excluded from the figures above. */
  sessionsUpcoming: number;
};

/** Prescribed volume for one occurrence: sets × midpoint reps × target load. */
export function prescribedVolume(p: Prescription): number {
  const load = p.loadTarget ?? 0;
  if (load <= 0) return 0;
  return Math.round(p.sets * midpointReps(p.reps) * load);
}

/**
 * Reps as a single number.
 *
 * The field is free text because a prescription is written like "8-10", "AMRAP"
 * or "30s". A range takes its midpoint; anything without a number contributes
 * nothing rather than guessing.
 */
export function midpointReps(reps: string): number {
  const nums = String(reps ?? "").match(/\d+/g);
  if (!nums || nums.length === 0) return 0;
  const values = nums.map(Number).filter((n) => Number.isFinite(n));
  if (values.length === 0) return 0;
  if (values.length === 1) return values[0];
  // "8-10" → 9. More than two numbers is unusual; average them all.
  return values.reduce((a, b) => a + b, 0) / values.length;
}

/**
 * Build one bar per planned occurrence.
 *
 * Matching is by (sessionId, local calendar day): a session is credited only
 * for the day it was actually trained, so a weekly-repeating session doesn't
 * light up every week because it was done once.
 */
export function buildAdherenceSeries(
  prescriptions: Prescription[],
  occurrences: ScheduledOccurrence[],
  logged: LoggedSet[],
  timeZone?: string | null,
  /** Today in the athlete's zone, YYYY-MM-DD. Occurrences after it aren't due. */
  todayKey?: string,
): AdherencePoint[] {
  const bySession = new Map<string, Prescription[]>();
  for (const p of prescriptions) {
    const list = bySession.get(p.sessionId);
    if (list) list.push(p);
    else bySession.set(p.sessionId, [p]);
  }

  // Logged sets bucketed by sessionId|localDay.
  const loggedByKey = new Map<string, LoggedSet[]>();
  for (const s of logged) {
    const key = `${s.sessionId}|${localDayKey(s.timestamp, timeZone)}`;
    const list = loggedByKey.get(key);
    if (list) list.push(s);
    else loggedByKey.set(key, [s]);
  }

  const points: AdherencePoint[] = [];
  for (const occ of occurrences) {
    const pres = bySession.get(occ.sessionId);
    if (!pres || pres.length === 0) continue; // this exercise isn't in that session

    const day = String(occ.date).slice(0, 10);
    const programmedSets = pres.reduce((a, p) => a + Math.max(0, p.sets), 0);
    const programmedVolume = pres.reduce((a, p) => a + prescribedVolume(p), 0);

    const done = loggedByKey.get(`${occ.sessionId}|${day}`) ?? [];
    const completedSets = done.length;
    const completedVolume = Math.round(done.reduce((a, s) => a + s.reps * s.load, 0));

    const isUpcoming = todayKey ? day > todayKey : false;

    points.push({
      date: day,
      sessionName: pres[0].sessionName,
      programmedSets,
      completedSets,
      extraSets: Math.max(0, completedSets - programmedSets),
      // A session that hasn't happened yet isn't missed. Counting it as one
      // would show a block on its first day as ~0% adherent, which says
      // nothing about the athlete and makes the number useless when it is
      // most needed.
      missedSets: isUpcoming ? 0 : Math.max(0, programmedSets - completedSets),
      programmedVolume,
      completedVolume,
      isUpcoming,
    });
  }

  return points.sort((a, b) => a.date.localeCompare(b.date));
}

/** Totals over occurrences that have actually come due. */
export function summarise(points: AdherencePoint[]): AdherenceSummary {
  const due = points.filter((p) => !p.isUpcoming);
  const programmedSets = due.reduce((a, p) => a + p.programmedSets, 0);
  const completedSets = due.reduce((a, p) => a + p.completedSets, 0);
  return {
    programmedSets,
    completedSets,
    // Uncapped on purpose: 120% is a real and useful reading, and clamping it
    // to 100 would hide that the athlete is routinely doing more than written.
    adherencePct: programmedSets > 0 ? Math.round((completedSets / programmedSets) * 100) : null,
    sessionsPlanned: due.length,
    sessionsTrained: due.filter((p) => p.completedSets > 0).length,
    sessionsUpcoming: points.length - due.length,
  };
}

/** A stacked bar, in the drawing order the chart paints. */
export type StackedBar = {
  point: AdherencePoint;
  /** Fractions of the chart's full height, 0–1. */
  completed: number;
  missed: number;
  extra: number;
};

/**
 * Scale the series to fractions of the tallest bar.
 *
 * The scale is shared across every bar so heights stay comparable — scaling
 * each bar to its own total would make a 2-set day look like a 12-set one.
 */
export function toStackedBars(points: AdherencePoint[]): { bars: StackedBar[]; max: number } {
  const max = points.reduce((m, p) => Math.max(m, p.programmedSets, p.completedSets), 0);
  if (max === 0) return { bars: points.map((point) => ({ point, completed: 0, missed: 0, extra: 0 })), max: 0 };

  return {
    max,
    bars: points.map((point) => ({
      point,
      // Completed is capped at programmed; anything beyond is the extra segment,
      // so the three never sum past the taller of the two totals.
      completed: Math.min(point.completedSets, point.programmedSets) / max,
      missed: point.missedSets / max,
      extra: point.extraSets / max,
    })),
  };
}

/** Y-axis ticks: 0, mid, max — enough to read a bar without crowding it. */
export function axisTicks(max: number): number[] {
  if (max <= 0) return [0];
  if (max <= 2) return [0, max];
  const mid = Math.round(max / 2);
  return [0, mid, max];
}

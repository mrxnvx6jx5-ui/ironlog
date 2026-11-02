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
import { weekNumberFor } from "@/lib/programs/week-focus";
import type { WeekPlanEntry } from "@/lib/programs/weekly-plan";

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
  /** 1-based block week this occurrence falls in — see `buildAdherenceSeries`. */
  week: number;
  sessionName: string;
  programmedSets: number;
  completedSets: number;
  /** Completed beyond what was programmed — extra work, not a shortfall. */
  extraSets: number;
  /** Programmed but not done. */
  missedSets: number;
  programmedVolume: number;
  completedVolume: number;
  /** Prescribed working load, kg. Null for bodyweight/mobility work. */
  programmedLoad: number | null;
  /** Heaviest set actually logged that day — "what I lifted". */
  completedLoad: number | null;
  /** Mean load across the day's sets; catches a single heavy set carrying a light session. */
  completedAvgLoad: number | null;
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
  /**
   * Achieved load as a percentage of prescribed, averaged over sessions that
   * had both. Null when nothing loaded has come due — a bodyweight exercise
   * has no target to hit, and reporting 0% would be wrong, not strict.
   */
  loadAdherencePct: number | null;
  /** Most recent prescribed / achieved pair, for the headline comparison. */
  latestProgrammedLoad: number | null;
  latestCompletedLoad: number | null;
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
  /**
   * The lift's week-by-week load ladder, parsed from the program's own
   * progression prose (lib/programs/weekly-plan). `Exercise.loadTarget` is a
   * single standing number, so without this every bar's "programmed" height
   * is the SAME value for the whole block — a deload week looks identical to
   * a peak week, and the chart cannot show a ramp at all. Where the ladder
   * names a week, its load wins; where it doesn't (an accessory with no
   * ladder, or a bodyweight-anchored week), the standing loadTarget is still
   * the fallback.
   */
  ladder: WeekPlanEntry[] = [],
): AdherencePoint[] {
  const ladderLoadByWeek = new Map(
    ladder.filter((w): w is WeekPlanEntry & { load: number } => w.load !== null).map((w) => [w.week, w.load]),
  );

  const bySession = new Map<string, Prescription[]>();
  for (const p of prescriptions) {
    const list = bySession.get(p.sessionId);
    if (list) list.push(p);
    else bySession.set(p.sessionId, [p]);
  }

  // The block's own week 1 — the earliest day any of this exercise's
  // sessions were ever scheduled, across every session it appears in. Read
  // off the occurrences themselves rather than taking a parameter, so a
  // caller can't pass a block start that disagrees with the very dates it's
  // numbering.
  const blockStartKey = occurrences.length > 0
    ? occurrences.map((o) => String(o.date).slice(0, 10)).sort()[0]
    : null;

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
    const week = blockStartKey ? weekNumberFor(day, blockStartKey) ?? 1 : 1;
    const programmedSets = pres.reduce((a, p) => a + Math.max(0, p.sets), 0);
    const programmedVolume = pres.reduce((a, p) => a + prescribedVolume(p), 0);

    // The session's working load. Where a session prescribes the same exercise
    // more than once, the heaviest target is the one being trained toward.
    // The ladder's OWN number for this week wins over the standing
    // loadTarget — see the ladder param's doc-comment above.
    const targets = pres.map((p) => p.loadTarget).filter((l): l is number => typeof l === "number" && l > 0);
    const standingLoad = targets.length > 0 ? Math.max(...targets) : null;
    const programmedLoad = ladderLoadByWeek.get(week) ?? standingLoad;

    const done = loggedByKey.get(`${occ.sessionId}|${day}`) ?? [];
    const completedSets = done.length;
    const completedVolume = Math.round(done.reduce((a, s) => a + s.reps * s.load, 0));

    const loads = done.map((s) => s.load).filter((l) => l > 0);
    const completedLoad = loads.length > 0 ? Math.max(...loads) : null;
    const completedAvgLoad =
      loads.length > 0 ? Math.round((loads.reduce((a, b) => a + b, 0) / loads.length) * 10) / 10 : null;

    const isUpcoming = todayKey ? day > todayKey : false;

    points.push({
      date: day,
      week,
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
      programmedLoad,
      completedLoad,
      completedAvgLoad,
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
    ...loadSummary(due),
  };
}

/** Load figures, over the due sessions that actually prescribed a load. */
function loadSummary(due: AdherencePoint[]) {
  const loaded = due.filter((p) => p.programmedLoad !== null && p.programmedLoad > 0);
  const trained = loaded.filter((p) => p.completedLoad !== null);

  // Averaged per session rather than summed: each session is one attempt at
  // hitting its target, and summing would let one heavy day mask several light
  // ones.
  const ratios = trained.map((p) => (p.completedLoad as number) / (p.programmedLoad as number));

  // The most recent session actually trained, not merely the most recent one
  // prescribed. A block whose next session is still ahead should show the last
  // real attempt, not an empty comparison against a session nobody has done.
  const latest = trained.length > 0 ? trained[trained.length - 1] : loaded[loaded.length - 1] ?? null;

  return {
    loadAdherencePct:
      ratios.length > 0 ? Math.round((ratios.reduce((a, b) => a + b, 0) / ratios.length) * 100) : null,
    latestProgrammedLoad: latest?.programmedLoad ?? null,
    latestCompletedLoad: latest?.completedLoad ?? null,
  };
}

/** Whether any occurrence prescribes a load — decides which metric the chart shows. */
export function hasLoadTarget(points: AdherencePoint[]): boolean {
  return points.some((p) => p.programmedLoad !== null && p.programmedLoad > 0);
}

export type Metric = "load" | "sets";

/** Load where the programming defines one, sets otherwise. */
export function chooseMetric(points: AdherencePoint[]): Metric {
  return hasLoadTarget(points) ? "load" : "sets";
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
export function toStackedBars(
  points: AdherencePoint[],
  metric: Metric = "sets",
): { bars: StackedBar[]; max: number; unit: string } {
  const unit = metric === "load" ? "kg" : "sets";

  // Programmed and achieved for each bar, in the chosen metric.
  const pair = (p: AdherencePoint): [number, number] =>
    metric === "load"
      ? [p.programmedLoad ?? 0, p.completedLoad ?? 0]
      : [p.programmedSets, p.completedSets];

  let max: number;
  if (metric === "load") {
    // Anchored to the PLAN, not to whatever got lifted: 120% of the heaviest
    // *programmed* week gives headroom above the tallest bar, so the ramp
    // and a deload's drop read as the shape they actually are rather than
    // the tallest bar — programmed or lifted — sitting flush against the
    // top of the chart with nothing to compare it to.
    //
    // Widened past that 120% only if a real lift exceeds it — an athlete
    // having a big day is never clipped off the top just to keep the axis
    // exactly at the plan's headroom.
    const maxProgrammed = points.reduce((m, p) => Math.max(m, p.programmedLoad ?? 0), 0);
    const maxCompleted = points.reduce((m, p) => Math.max(m, p.completedLoad ?? 0), 0);
    max = Math.max(maxProgrammed * 1.2, maxCompleted);
  } else {
    max = points.reduce((m, p) => {
      const [prog, done] = pair(p);
      return Math.max(m, prog, done);
    }, 0);
  }

  if (max === 0) {
    return { bars: points.map((point) => ({ point, completed: 0, missed: 0, extra: 0 })), max: 0, unit };
  }

  return {
    max,
    unit,
    bars: points.map((point) => {
      const [prog, done] = pair(point);
      // An upcoming session is not a shortfall, so it contributes no missed
      // segment however far short its (absent) result falls.
      const missed = point.isUpcoming ? 0 : Math.max(0, prog - done);
      return {
        point,
        completed: Math.min(done, prog) / max,
        missed: missed / max,
        extra: Math.max(0, done - prog) / max,
      };
    }),
  };
}

/** Y-axis ticks: 0, mid, max — enough to read a bar without crowding it. */
export function axisTicks(max: number): number[] {
  if (max <= 0) return [0];
  if (max <= 2) return [0, max];
  const mid = Math.round(max / 2);
  return [0, mid, max];
}

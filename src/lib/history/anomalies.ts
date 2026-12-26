// Flags logged weights that look like a mistake — a mistyped digit, pounds
// entered as kilos, a whole workout logged against the wrong plate. Pure and
// unit-tested: no IO, no AI call. Nothing here corrects anything; it only
// produces a FlaggedSet for a screen (or script) to show an athlete, who
// decides whether it's really wrong. See docs/edit-history-weights.md.

import { epley1RM, round1 } from "@/lib/history/stats";

/** A working set as logged, with the fields needed to judge whether it's an
 *  outlier against the athlete's own history. `correctedAt`/`confirmedAt` are
 *  non-null once an athlete has already corrected or confirmed this set's
 *  load — such a set is never re-flagged. */
export type LoggedSet = {
  id: string;
  workoutId: string;
  /** ISO date of the workout this set belongs to. */
  date: string;
  exerciseName: string;
  setNumber: number;
  reps: number;
  load: number;
  warmup: boolean;
  durationSeconds: number | null;
  distanceMeters: number | null;
  side: "L" | "R" | null;
  correctedAt: string | null;
  confirmedAt: string | null;
};

export type AnomalyRule = "nearby-sessions" | "same-workout";
export type SuggestionReason = "extra-digit" | "missing-digit" | "pounds-as-kilos";

export type Suggestion = {
  load: number;
  reason: SuggestionReason;
};

export type FlaggedSet = {
  id: string;
  workoutId: string;
  date: string;
  exerciseName: string;
  setNumber: number;
  reps: number;
  load: number;
  /** The median this set was compared against, on the same scale as the set
   *  (estimated 1RM for rep-based sets, raw load for timed/distance). */
  baseline: number;
  /** Which scale `baseline` is on — needed to turn it back into a weight
   *  comparable to `load` (see src/lib/history/edit-preview.ts). */
  kind: Kind;
  rule: AnomalyRule;
  direction: "high" | "low";
  suggestion: Suggestion | null;
};

// --- Thresholds — starting points per docs/edit-history-weights.md, to be
// revised against real history in Step 1. ---

/** Rule A: look up to this many sessions before and after, each side. */
export const NEARBY_SESSION_WINDOW = 5;
/** Rule A needs at least this many other sessions (both sides combined). */
export const MIN_NEARBY_SESSIONS = 3;
/** Rule A: flag at this multiple of the nearby-session baseline or above. */
export const NEARBY_HIGH_RATIO = 1.5;
/** Rule A: flag at this multiple of the nearby-session baseline or below. */
export const NEARBY_LOW_RATIO = 0.4;
/** Rule B needs at least this many other working sets in the same workout. */
export const MIN_WORKOUT_OTHER_SETS = 2;
/** Rule B: flag at this multiple of the same-workout median or above. */
export const WORKOUT_HIGH_RATIO = 3;
/** Rule B: flag at this multiple of the same-workout median or below. */
export const WORKOUT_LOW_RATIO = 1 / 3;
/** A suggestion is offered only if it lands within this fraction of baseline. */
export const SUGGESTION_TOLERANCE = 0.15;
/** Pounds per kilogram, for the "logged lb as kg" slip. */
export const LBS_PER_KG = 2.2046;

export type Kind = "reps" | "timed" | "distance";

function kindOf(s: LoggedSet): Kind {
  if (s.distanceMeters != null) return "distance";
  if (s.durationSeconds != null) return "timed";
  return "reps";
}

/** The scale sets are compared on: estimated 1RM for rep-based work (so a
 *  heavy single isn't penalised for following a set of ten), raw load for
 *  timed/distance work (reps is usually 1 and carries no information). */
function metricOf(load: number, reps: number, kind: Kind): number {
  return kind === "reps" ? epley1RM(load, reps) : load;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function withinTolerance(value: number, baseline: number): boolean {
  return baseline > 0 && Math.abs(value - baseline) <= baseline * SUGGESTION_TOLERANCE;
}

/** One common data-entry slip, applied to the logged load. */
function candidateLoads(load: number): { load: number; reason: SuggestionReason }[] {
  return [
    { load: load / 10, reason: "extra-digit" },
    { load: load * 10, reason: "missing-digit" },
    { load: Math.round((load / LBS_PER_KG) * 2) / 2, reason: "pounds-as-kilos" },
  ];
}

function suggestionFor(set: LoggedSet, baseline: number, kind: Kind): Suggestion | null {
  const matches = candidateLoads(set.load).filter((c) =>
    withinTolerance(metricOf(c.load, set.reps, kind), baseline),
  );
  if (matches.length !== 1) return null;
  return { load: round1(matches[0].load), reason: matches[0].reason };
}

type Session = { workoutId: string; date: string; sets: LoggedSet[] };

/** This exercise+kind's sets, grouped into sessions (one per workout) and
 *  ordered oldest to newest. */
function buildSessions(sets: LoggedSet[]): Session[] {
  const byWorkout = new Map<string, Session>();
  for (const s of sets) {
    const existing = byWorkout.get(s.workoutId);
    if (existing) existing.sets.push(s);
    else byWorkout.set(s.workoutId, { workoutId: s.workoutId, date: s.date, sets: [s] });
  }
  return Array.from(byWorkout.values()).sort((a, b) =>
    a.date === b.date ? a.workoutId.localeCompare(b.workoutId) : a.date < b.date ? -1 : 1,
  );
}

type Comparison = { baseline: number; rule: AnomalyRule; flagged: boolean; direction: "high" | "low" } | null;

function compare(set: LoggedSet, sessions: Session[], kind: Kind): Comparison {
  const sessionIndex = sessions.findIndex((sess) => sess.workoutId === set.workoutId);
  const before = sessions.slice(Math.max(0, sessionIndex - NEARBY_SESSION_WINDOW), sessionIndex);
  const after = sessions.slice(sessionIndex + 1, sessionIndex + 1 + NEARBY_SESSION_WINDOW);
  const nearby = [...before, ...after];

  const value = metricOf(set.load, set.reps, kind);

  if (nearby.length >= MIN_NEARBY_SESSIONS) {
    const pool = nearby.flatMap((sess) => sess.sets.map((s) => metricOf(s.load, s.reps, kind)));
    const baseline = median(pool);
    const ratio = value / baseline;
    if (ratio >= NEARBY_HIGH_RATIO) return { baseline, rule: "nearby-sessions", flagged: true, direction: "high" };
    if (ratio <= NEARBY_LOW_RATIO) return { baseline, rule: "nearby-sessions", flagged: true, direction: "low" };
    return { baseline, rule: "nearby-sessions", flagged: false, direction: "high" };
  }

  const others = sessions[sessionIndex].sets.filter((s) => s.id !== set.id);
  if (others.length < MIN_WORKOUT_OTHER_SETS) return null;

  const baseline = median(others.map((s) => metricOf(s.load, s.reps, kind)));
  const ratio = value / baseline;
  if (ratio >= WORKOUT_HIGH_RATIO) return { baseline, rule: "same-workout", flagged: true, direction: "high" };
  if (ratio <= WORKOUT_LOW_RATIO) return { baseline, rule: "same-workout", flagged: true, direction: "low" };
  return { baseline, rule: "same-workout", flagged: false, direction: "high" };
}

/**
 * Flag working sets whose load looks out of line with the athlete's own
 * history. Warm-ups, zero-load sets, and sets already corrected or confirmed
 * are never flagged — the first two are also excluded from every baseline,
 * so one bad warm-up can't make a real set look wrong (or vice versa).
 */
export function detectAnomalies(sets: LoggedSet[]): FlaggedSet[] {
  const working = sets.filter((s) => !s.warmup && s.load > 0);

  const groups = new Map<string, LoggedSet[]>();
  for (const s of working) {
    const key = `${s.exerciseName}::${kindOf(s)}`;
    const arr = groups.get(key) ?? [];
    arr.push(s);
    groups.set(key, arr);
  }

  const flags: FlaggedSet[] = [];
  for (const [key, group] of groups) {
    const kind = key.slice(key.lastIndexOf("::") + 2) as Kind;
    const sessions = buildSessions(group);

    for (const set of group) {
      const result = compare(set, sessions, kind);
      if (!result || !result.flagged) continue;
      if (set.correctedAt || set.confirmedAt) continue;

      flags.push({
        id: set.id,
        workoutId: set.workoutId,
        date: set.date,
        exerciseName: set.exerciseName,
        setNumber: set.setNumber,
        reps: set.reps,
        load: set.load,
        baseline: round1(result.baseline),
        kind,
        rule: result.rule,
        direction: result.direction,
        suggestion: suggestionFor(set, result.baseline, kind),
      });
    }
  }

  return flags.sort((a, b) =>
    a.date === b.date ? a.exerciseName.localeCompare(b.exerciseName) : a.date < b.date ? -1 : 1,
  );
}

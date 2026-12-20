/**
 * Exercises measured in time rather than reps.
 *
 * A plank is not "30 reps". Until now the prescription had nowhere to put that,
 * so time was smuggled into the reps string as "30s" — which every reader then
 * had to guess at. `parseInt("30s")` is 30, so a 30-second plank logged as
 * thirty repetitions: it inflated rep counts, it made a plank look like the
 * highest-rep movement in the block, and the athlete got a reps box to type
 * into when what they needed was a clock.
 *
 * Time now lives in its own field (`Exercise.durationSeconds`, and
 * `SetLog.durationSeconds` for what was actually held). This module is the
 * bridge: it reads the old strings so existing programs can be migrated
 * without anyone re-entering them, and it formats durations for display.
 *
 * The parser is deliberately conservative. A bare number is reps, always — "30"
 * means thirty reps, and only an explicit unit ("30s", "45 sec", "1 min") or a
 * clock format ("1:30") makes it time. Guessing the other way would silently
 * convert every high-rep set in every program into a duration.
 */

import { formatDistance, parseDistance, distanceQualifier, isDistance } from "./distance";

/** Longest sensible prescribed effort. Anything above is a parse gone wrong. */
export const MAX_DURATION_SECONDS = 3600;

/**
 * Seconds from a prescription string, or null when it isn't a duration.
 *
 * Handles what actually appears in these programs: "30s", "30 sec", "45
 * seconds", "1 min", "2 minutes", "1:30", and ranges like "30-45s" (the lead
 * value wins, matching how reps ranges are already read).
 */
export function parseDuration(reps: string | null | undefined): number | null {
  const text = String(reps ?? "").trim().toLowerCase();
  if (!text) return null;

  // Clock format: "1:30", "0:45". Minutes:seconds, seconds always two digits.
  const clock = text.match(/^(\d{1,2}):([0-5]\d)$/);
  if (clock) return clamp(Number(clock[1]) * 60 + Number(clock[2]));

  // The number, and the unit sitting immediately after it.
  //
  // Adjacency is what makes this safe. Taking the unit from the END of the
  // string instead reads "12s each side" as unit "side" and gives up, and a
  // prescription written that way is extremely common. Reading it from the
  // front ignores whatever qualifier follows ("each side", "/leg", "per arm")
  // without letting that qualifier decide whether this is time at all.
  const lead = text.match(/^(\d+(?:\.\d+)?)\s*([a-z]*)/);
  if (!lead) return null; // no leading number: "AMRAP", "to failure"

  const value = Number(lead[1]);
  let unit = lead[2];

  // A range writes the unit once, on the trailing value ("30-45s each side").
  if (!unit) {
    const range = text.match(/^\d+(?:\.\d+)?\s*[-–—]\s*\d+(?:\.\d+)?\s*([a-z]+)/);
    unit = range ? range[1] : "";
  }

  if (SECOND_UNITS.has(unit)) return clamp(Math.round(value));
  if (MINUTE_UNITS.has(unit)) return clamp(Math.round(value * 60));

  // A bare number ("12 each side"), or a unit that isn't time ("5 rounds",
  // "3x30s" — whose adjacent "unit" is an x), is not a duration.
  return null;
}

/**
 * The qualifier trailing a prescription — "each side", "/leg", "per arm".
 *
 * Moving time into its own field rewrites reps to "1", which would silently
 * drop that instruction. It carries real meaning ("12s each side" is twice the
 * work of "12s"), so it is pulled out here to be preserved elsewhere rather
 * than thrown away.
 */
export function durationQualifier(reps: string | null | undefined): string {
  const text = String(reps ?? "").trim().toLowerCase();
  if (parseDuration(text) === null) return "";
  const rest = text
    .replace(/^\d+(?:\.\d+)?\s*[a-z]*(\s*[-–—]\s*\d+(?:\.\d+)?\s*[a-z]*)?/, "")
    .replace(/^[\s/·,-]+/, "")
    .trim();
  return rest;
}

/**
 * Whether a timed prescription is performed on each side separately.
 *
 * "30s each side" is two efforts, not one, and logging it as a single entry
 * means one side is recorded from memory or quietly skipped. The logger splits
 * it into a left and a right entry, so this has to be answerable from the
 * prescription alone.
 *
 * It reads from two places because the qualifier lives in two places. On rows
 * the timed migration touched it was moved into `notes` (rewriting reps to "1"
 * would have destroyed it); on rows entered since — freestyle, a hand-edited
 * program — it is still sitting in `reps`.
 *
 * The notes check matches a WHOLE "·"-separated segment, which is the shape the
 * migration and the generator both write. That is deliberate: a loose search
 * for "side" anywhere in free text would turn every side plank into a two-sided
 * movement, and a note reading "keep the left side down" with it.
 */
const PER_SIDE_INLINE =
  /\b(?:each|per|every)\s*(?:side|leg|arm|hand|hip|shoulder)s?\b|\/\s*(?:side|leg|arm)s?\b/i;
const PER_SIDE_QUALIFIER =
  /^(?:(?:each|per|every)\s+)?(?:side|leg|arm|hand|hip|shoulder)s?$/i;

export function isPerSideText(reps: string | null | undefined, notes?: string | null): boolean {
  if (PER_SIDE_INLINE.test(String(reps ?? ""))) return true;
  return String(notes ?? "")
    .split("·")
    .some((segment) => PER_SIDE_QUALIFIER.test(segment.trim()));
}

/**
 * A timed OR distance-based movement prescribed per side. Scoped to those two
 * on purpose: a rep-counted "10 each side" already logs a number the athlete
 * types, and splitting it would change how every existing lunge is recorded.
 * A suitcase carry is the case that needs both halves of this check — it's
 * commonly distance-based ("20m each side"), not timed.
 */
export const isPerSide = (
  ex: {
    reps?: string;
    notes?: string | null;
    durationSeconds?: number | null;
    distanceMeters?: number | null;
    perSide?: boolean | null;
  },
): boolean => (isTimed(ex) || isDistance(ex)) && (ex.perSide === true || isPerSideText(ex.reps, ex.notes));

/**
 * How many logged entries one prescribed set is worth: two for a timed or
 * distance-based per-side movement (left, then right), one for everything
 * else. Every reader that groups sets into rounds steps by this.
 */
export const setStride = (
  ex: {
    reps?: string;
    notes?: string | null;
    durationSeconds?: number | null;
    distanceMeters?: number | null;
    perSide?: boolean | null;
  },
): 1 | 2 => (isPerSide(ex) ? 2 : 1);

/** Left always leads, so the athlete never has to remember which side is next. */
export const SIDES = ["L", "R"] as const;
export type Side = (typeof SIDES)[number];
export const SIDE_LABELS: Record<Side, string> = { L: "Left", R: "Right" };

const SECOND_UNITS = new Set(["s", "sec", "secs", "second", "seconds"]);
// Deliberately NOT "m": that's the standard abbreviation for METRES (see
// lib/workout/distance.ts), and treating it as minutes here is exactly what
// turned a 20-metre suitcase carry into a 1200-second one — see
// prisma/migrations/add_distance_exercises.sql. Only the unambiguous spellings
// mean minutes.
const MINUTE_UNITS = new Set(["min", "mins", "minute", "minutes"]);

function clamp(seconds: number): number | null {
  if (!Number.isFinite(seconds) || seconds <= 0) return null;
  return Math.min(Math.round(seconds), MAX_DURATION_SECONDS);
}

/** Whether a prescription string is really a duration in disguise. */
export const isDurationText = (reps: string | null | undefined): boolean =>
  parseDuration(reps) !== null;

/**
 * A duration for display: seconds up to a minute, then m:ss.
 *
 * "45s" reads better than "0:45" for the short holds that make up most timed
 * work, and "1:30" better than "90s" once past a minute.
 */
export function formatDuration(seconds: number | null | undefined): string {
  const total = Math.max(0, Math.round(Number(seconds ?? 0)));
  if (total < 60) return `${total}s`;
  const m = Math.floor(total / 60);
  const s = total % 60;
  return s === 0 ? `${m}:00` : `${m}:${String(s).padStart(2, "0")}`;
}

/**
 * The prescription for one exercise: "3 × 30s" timed, "3 × 20m" by distance,
 * "3 × 8" by reps. `distanceMeters` is checked ahead of `durationSeconds` only
 * because a prescription is one or the other, never both — the order doesn't
 * matter in practice, just needs to pick a tie-break.
 */
export function describePrescription(
  sets: number,
  reps: string,
  durationSeconds?: number | null,
  distanceMeters?: number | null,
): string {
  const prescribed = distanceMeters
    ? formatDistance(distanceMeters)
    : durationSeconds
      ? formatDuration(durationSeconds)
      : reps;
  return `${sets} × ${prescribed}`;
}

/**
 * An exercise is timed when it carries a duration. Read through one helper
 * rather than checked inline, so the rule stays in one place — and so this
 * reads the same way `isDistance` in lib/workout/distance.ts does, for the
 * other prescription type a plain reps box can't hold.
 */
export const isTimed = (ex: { durationSeconds?: number | null }): boolean =>
  typeof ex.durationSeconds === "number" && ex.durationSeconds > 0;

/**
 * Library movements that are held rather than repeated.
 *
 * Used to default a *newly added* exercise to a timed prescription — pulling a
 * plank in mid-workout should offer a clock, not a reps box. Matched on the
 * name because the library has no column saying so, and adding one would mean
 * curating 600 rows to answer a question the name already answers.
 *
 * Only patterns that are always timed. "Squat" is not here even though a wall
 * sit is, which is why the specific "wall sit" is matched instead.
 */
const TIMED_NAME_PATTERNS: RegExp[] = [
  /\bplanks?\b/,
  /\bhold\b|\bholds\b/,
  /\bwall sit\b/,
  /\bcarry\b|\bcarries\b|\bfarmer'?s\b|\byoke walk\b/,
  /\bdead ?hang\b/,
  /\bhollow\b/,
  /\bl-?sit\b/,
  /\bstretch\b/,
  /\bpose\b|\bdownward dog\b|\bcat-?cow\b/,
  /\bisometric\b|\biso hold\b/,
];

/** Whether a library movement is naturally measured in time. */
export function isTimedMovement(name: string): boolean {
  const n = String(name ?? "").toLowerCase();
  return TIMED_NAME_PATTERNS.some((p) => p.test(n));
}

/** Everything a prescription needs to decide whether it is timed or distance-based. */
export type PrescriptionInput = {
  reps: string;
  durationSeconds?: number | null;
  distanceMeters?: number | null;
  notes?: string | null;
};

/** What a prescription settles to once normalised — see below. */
export type NormalisedPrescription = {
  reps: string;
  durationSeconds: number | null;
  distanceMeters: number | null;
  perSide: boolean;
  notes: string | null | undefined;
};

/**
 * Settle what a prescription actually is: rep-counted, timed, or
 * distance-based.
 *
 * Every place an Exercise row gets written — AI generation, a hand-added
 * exercise, a freestyle session, a mid-workout pull-in — has to answer this the
 * same way, or the same movement times a coin flip on whether the logger shows
 * a reps box, a clock or a metres box depending on which door it came in
 * through. This is that one answer, called from all of them.
 *
 * An explicit `durationSeconds` or `distanceMeters` wins (in that order —
 * they're never both set in practice, so the tie-break doesn't matter).
 * Failing both, a duration or distance hidden in the reps text is recovered
 * ("30s each side" is not thirty reps; "20m" is not twenty either) — time is
 * checked first, matching the order these units were added in and because
 * nothing in "30s" could ever be misread as a distance unit. Failing all of
 * that, a movement the library names as a hold — plank, carry, dead hang —
 * still gets a sensible TIMED default rather than a reps box it can't use;
 * there is no equivalent distance default; a carry with no distance or time
 * given at all falls back to the timed default, same as it always has, so
 * this never silently changes what an exercise becomes where nothing told it
 * to. A settled prescription is one effort per set, so its reps become "1";
 * the per-side qualifier a rewritten "1" would otherwise destroy is preserved
 * in `notes` instead.
 */
export function normaliseTimedPrescription(
  prescription: PrescriptionInput,
  exerciseName: string,
): NormalisedPrescription {
  const seconds = prescription.durationSeconds ?? parseDuration(prescription.reps);
  const meters = !seconds ? (prescription.distanceMeters ?? parseDistance(prescription.reps)) : null;

  if (!seconds && !meters) {
    if (isTimedMovement(exerciseName)) {
      return normaliseTimedPrescription({ ...prescription, durationSeconds: 30 }, exerciseName);
    }
    return {
      reps: prescription.reps,
      durationSeconds: null,
      distanceMeters: null,
      perSide: false,
      notes: prescription.notes,
    };
  }

  const qualifier = seconds ? durationQualifier(prescription.reps) : distanceQualifier(prescription.reps);
  const notes =
    qualifier && !(prescription.notes ?? "").toLowerCase().includes(qualifier)
      ? [prescription.notes, qualifier].filter(Boolean).join(" · ")
      : prescription.notes;

  return {
    reps: "1",
    durationSeconds: seconds ?? null,
    distanceMeters: meters ?? null,
    perSide: isPerSideText(prescription.reps, notes),
    notes,
  };
}

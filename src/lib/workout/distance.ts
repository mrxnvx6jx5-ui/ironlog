/**
 * Exercises measured in distance rather than reps or time.
 *
 * A suitcase carry prescribed for "20m" has nowhere obvious to put that
 * either — reps makes it 20 repetitions of nothing, and `lib/workout/duration`
 * used to make it worse: "m" was read as MINUTES there (the standard
 * abbreviation collides with metres), so "20m" became a 1200-second hold. See
 * prisma/migrations/add_distance_exercises.sql for the one program row that
 * actually happened to.
 *
 * Distance now lives in its own field (`Exercise.distanceMeters`, and
 * `SetLog.distanceMeters` for what was actually covered), always in METRES —
 * a kilometre prescription is converted on the way in, the same way
 * `duration.ts` converts minutes to seconds. This module is the parser and
 * formatter for it, parallel to `duration.ts` in shape, and deliberately
 * separate from it rather than folded in: an exercise is reps, timed, OR
 * distance-based, never two of the three, and keeping the parsers apart keeps
 * that an explicit choice at the call site instead of one combined function
 * guessing which of three things a bare number means.
 *
 * As conservative as `parseDuration`: a bare number is still reps, always.
 * Only an explicit unit ("20m", "1.5km", "400 metres") makes it a distance.
 */

/** Longest sensible prescribed distance. Anything above is a parse gone wrong. */
export const MAX_DISTANCE_METERS = 100_000; // 100km — generous for an ultra; catches a decimal-point slip

const METRE_UNITS = new Set(["m", "metre", "metres", "meter", "meters"]);
const KM_UNITS = new Set(["km", "kilometre", "kilometres", "kilometer", "kilometers"]);

function clamp(meters: number): number | null {
  if (!Number.isFinite(meters) || meters <= 0) return null;
  return Math.min(meters, MAX_DISTANCE_METERS);
}

/**
 * Metres from a prescription string, or null when it isn't a distance.
 *
 * Handles "20m", "20 m", "400 metres", "1.5km", "0.4 km", and ranges like
 * "20-30m" (the lead value wins, matching how reps ranges and durations are
 * already read). Unit must sit immediately after the number — "20 each side"
 * has no adjacent unit and stays reps; "3x20m" has an adjacent "x" rather
 * than a distance unit either.
 */
export function parseDistance(reps: string | null | undefined): number | null {
  const text = String(reps ?? "").trim().toLowerCase();
  if (!text) return null;

  const lead = text.match(/^(\d+(?:\.\d+)?)\s*([a-z]*)/);
  if (!lead) return null; // no leading number: "AMRAP", "to failure"

  const value = Number(lead[1]);
  let unit = lead[2];

  // A range writes the unit once, on the trailing value ("20-30m each side").
  if (!unit) {
    const range = text.match(/^\d+(?:\.\d+)?\s*[-–—]\s*\d+(?:\.\d+)?\s*([a-z]+)/);
    unit = range ? range[1] : "";
  }

  if (METRE_UNITS.has(unit)) return clamp(value);
  if (KM_UNITS.has(unit)) return clamp(value * 1000);

  // A bare number ("20 each side"), or a unit that isn't a distance ("5
  // rounds", "3x20m" — whose adjacent "unit" is an x), is not a distance.
  return null;
}

/** Whether a prescription string is really a distance in disguise. */
export const isDistanceText = (reps: string | null | undefined): boolean =>
  parseDistance(reps) !== null;

/**
 * The qualifier trailing a distance prescription — "each side", "/leg".
 *
 * Mirrors `durationQualifier` in duration.ts exactly, for the same reason:
 * normalising a distance prescription rewrites reps to "1", which would
 * silently drop "20m each side" down to a single twenty-metre carry instead
 * of two. Kept here rather than shared with duration.ts so each module stays
 * readable on its own — the regex is identical by construction, not by
 * import, and the two are small enough that drift would show up immediately
 * in either one's tests.
 */
export function distanceQualifier(reps: string | null | undefined): string {
  const text = String(reps ?? "").trim().toLowerCase();
  if (parseDistance(text) === null) return "";
  const rest = text
    .replace(/^\d+(?:\.\d+)?\s*[a-z]*(\s*[-–—]\s*\d+(?:\.\d+)?\s*[a-z]*)?/, "")
    .replace(/^[\s/·,-]+/, "")
    .trim();
  return rest;
}

/** An exercise is distance-based when it carries a prescribed distance. */
export const isDistance = (ex: { distanceMeters?: number | null }): boolean =>
  typeof ex.distanceMeters === "number" && ex.distanceMeters > 0;

/**
 * A distance for display: metres up to a kilometre, then km (one decimal,
 * trimmed) — "20m" reads better than "0.02km" for the short carries that make
 * up most of this work, and "1.5km" better than "1500m" for a run.
 */
export function formatDistance(meters: number | null | undefined): string {
  const total = Math.max(0, Number(meters ?? 0));
  if (total < 1000) {
    return `${Number.isInteger(total) ? total : total.toFixed(1)}m`;
  }
  const km = total / 1000;
  return `${Number.isInteger(km) ? km : Math.round(km * 10) / 10}km`;
}

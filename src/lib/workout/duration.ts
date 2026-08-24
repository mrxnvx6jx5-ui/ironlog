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

const SECOND_UNITS = new Set(["s", "sec", "secs", "second", "seconds"]);
const MINUTE_UNITS = new Set(["m", "min", "mins", "minute", "minutes"]);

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

/** The prescription for one exercise: "3 × 30s" timed, "3 × 8" by reps. */
export function describePrescription(
  sets: number,
  reps: string,
  durationSeconds?: number | null,
): string {
  return `${sets} × ${durationSeconds ? formatDuration(durationSeconds) : reps}`;
}

/**
 * An exercise is timed when it carries a duration. Read through one helper
 * rather than checked inline, so the rule stays in one place if a later
 * prescription ever pairs reps *and* time (a weighted carry for distance and
 * time, say) and this has to become cleverer.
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

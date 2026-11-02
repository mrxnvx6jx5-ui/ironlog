/**
 * Matching logged workouts to scheduled days.
 *
 * `ScheduledSession.date` is a DATE — a calendar day in the athlete's own
 * timezone. `WorkoutLog.date` is a UTC timestamp. Comparing them by slicing the
 * first ten characters off the timestamp compares a UTC day against a local one,
 * which silently fails for anyone training far enough from UTC.
 *
 * In Australia (UTC+10/+11) that is every session before ~10am: a 6:54am
 * workout on the 13th is stored as 20:54 on the 12th, so the scheduled session
 * for the 13th never matched and the calendar showed it as still to do.
 *
 * The fix is to derive the calendar day in the athlete's zone rather than the
 * server's. The client sends its IANA zone; UTC is the fallback, which is the
 * old behaviour and correct for anyone actually at UTC.
 */

/** A workout log, as selected for the completion check. */
export type LoggedDay = { id?: string; sessionId: string; date: string };

/**
 * The calendar day an instant falls on in `timeZone`, as YYYY-MM-DD.
 *
 * Uses en-CA because it formats as YYYY-MM-DD natively, avoiding a manual
 * reassembly of parts. An unparseable date or unknown zone falls back rather
 * than throwing — a bad row should cost one tick mark, not the whole calendar.
 */
export function localDayKey(timestamp: string, timeZone?: string | null): string {
  const d = new Date(timestamp);
  if (Number.isNaN(d.getTime())) return String(timestamp).slice(0, 10);
  if (!timeZone) return d.toISOString().slice(0, 10);
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(d);
  } catch {
    // Intl throws RangeError on an unknown zone (a spoofed or stale tz string).
    return d.toISOString().slice(0, 10);
  }
}

/** `sessionId|YYYY-MM-DD` keys for every logged workout, in the athlete's zone. */
export function completionKeys(
  logs: LoggedDay[] | null | undefined,
  timeZone?: string | null,
): Set<string> {
  const keys = new Set<string>();
  for (const log of logs ?? []) {
    if (!log?.sessionId || !log?.date) continue;
    keys.add(`${log.sessionId}|${localDayKey(log.date, timeZone)}`);
  }
  return keys;
}

/**
 * The same keys, mapped to the log that produced them.
 *
 * Lets a completed row link straight to its summary instead of the client
 * having to search history for "the workout on this session on this day".
 * Where a session was logged twice in a day the later log wins — that is the
 * one an athlete means by "the session I just did".
 */
export function completionIndex(
  logs: LoggedDay[] | null | undefined,
  timeZone?: string | null,
): Map<string, string> {
  const index = new Map<string, string>();
  for (const log of logs ?? []) {
    if (!log?.sessionId || !log?.date || !log?.id) continue;
    index.set(`${log.sessionId}|${localDayKey(log.date, timeZone)}`, log.id);
  }
  return index;
}

/** Whether a scheduled session has a matching logged workout. */
export function isCompleted(keys: Set<string>, sessionId: string, scheduledDate: string): boolean {
  // ScheduledSession.date is a DATE, but guard against a full ISO string
  // arriving from a driver that widens it.
  return keys.has(`${sessionId}|${String(scheduledDate).slice(0, 10)}`);
}

/**
 * Whether the workout just logged is the one that finishes the LAST session
 * still due on a program's calendar — every `ScheduledSession` row for the
 * program now has a matching log, AND this log is itself one of those slots
 * rather than an extra repeat logged after the block was already fully done
 * (see the "Do this session again" button on the workout summary page).
 *
 * `scheduled` is empty once a program is completed or archived (PATCH
 * /api/programs/[id] deletes those rows), so this naturally reads false for
 * any session logged against an already-finished block without the caller
 * having to check `completedAt`/`isArchived` separately.
 */
export function isFinalScheduledWorkout(
  scheduled: Array<{ sessionId: string; date: string }>,
  loggedKeys: Set<string>,
  thisSessionId: string,
  thisDayKey: string,
): boolean {
  if (scheduled.length === 0) return false;
  const matchesAScheduledSlot = scheduled.some(
    (s) => s.sessionId === thisSessionId && String(s.date).slice(0, 10) === thisDayKey,
  );
  if (!matchesAScheduledSlot) return false;
  return scheduled.every((s) => isCompleted(loggedKeys, s.sessionId, s.date));
}

/**
 * A timezone string safe to hand to Intl.
 *
 * The value arrives from a query parameter, so it is untrusted input that ends
 * up inside a formatter. Anything that isn't a plausible IANA name is dropped
 * in favour of UTC.
 */
export function safeTimeZone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  if (raw.length > 64 || !/^[A-Za-z][A-Za-z0-9+\-_/]*$/.test(raw)) return null;
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone: raw });
    return raw;
  } catch {
    return null;
  }
}

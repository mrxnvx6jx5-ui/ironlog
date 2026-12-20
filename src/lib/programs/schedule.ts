// Pure helpers for laying a program's weekly sessions onto the calendar with
// appropriate rest days, repeated for every week of a block. No IO — unit tested.
//
// Weekday indices are Monday-based: 0 = Monday … 6 = Sunday.

/** Weekday slots for N sessions/week, spaced to leave rest days between them. */
export function weekdayLayout(sessionCount: number): number[] {
  const presets: Record<number, number[]> = {
    1: [0], // Mon
    2: [0, 3], // Mon, Thu
    3: [0, 2, 4], // Mon, Wed, Fri
    4: [0, 1, 3, 4], // Mon, Tue, Thu, Fri
    5: [0, 1, 2, 4, 5], // Mon–Wed, Fri, Sat
    6: [0, 1, 2, 3, 4, 5], // Mon–Sat
    7: [0, 1, 2, 3, 4, 5, 6], // every day
  };
  if (sessionCount <= 0) return [];
  return presets[sessionCount] ?? [0, 1, 2, 3, 4, 5, 6];
}

/** Local YYYY-MM-DD for a Date. */
export function dateKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** The nearest Monday that is today or in the future (local midnight). */
export function nextMonday(from: Date): Date {
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  const daysUntilMonday = (1 - d.getDay() + 7) % 7; // getDay: 0=Sun..6=Sat
  d.setDate(d.getDate() + daysUntilMonday);
  return d;
}

/** Local-midnight Date from a "YYYY-MM-DD" key — the inverse of dateKey. */
export function parseDateKey(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}

/** `date` plus `days` (negative to go back), preserving local midnight. */
export function addDays(date: Date, days: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

export type PlannedSlot = { sessionIndex: number; date: string };

/**
 * Every session, every week of the block, mapped to a calendar date starting
 * from `startMonday`. `sessionIndex` refers to the order of sessions in the
 * program (0-based).
 */
export function blockSchedule(startMonday: Date, weeks: number, sessionCount: number): PlannedSlot[] {
  const layout = weekdayLayout(sessionCount);
  const out: PlannedSlot[] = [];
  for (let w = 0; w < Math.max(0, weeks); w++) {
    layout.forEach((weekday, sessionIndex) => {
      const d = new Date(startMonday);
      d.setDate(d.getDate() + w * 7 + weekday);
      out.push({ sessionIndex, date: dateKey(d) });
    });
  }
  return out;
}

/** The Monday of the week following the one `breakEnd` falls in. */
export function resumeMondayAfterBreak(breakEnd: Date): Date {
  // "The following week" — the Monday of the week AFTER the one `breakEnd`
  // falls in, not just the next Monday from today. nextMonday(breakEnd) would
  // return breakEnd itself when breakEnd IS a Monday; starting from the day
  // after it is what pushes a Monday-ending break into the week after, not
  // its own.
  return nextMonday(addDays(breakEnd, 1));
}

/** A ScheduledSession row with enough to re-date it past a break. */
export type BreakAffectedRow = {
  id: string;
  /** "YYYY-MM-DD". */
  date: string;
  /** The row's Session.order — fixes which weekday-of-week slot it owns. */
  sessionOrder: number;
};

/**
 * Push every affected session out past a break, continuing the program's
 * existing weekly weekday pattern (see blockSchedule / weekdayLayout) rather
 * than renumbering the block from scratch.
 *
 * `rows` must already be filtered down to the ones that actually need to
 * move — every not-yet-trained ScheduledSession dated on or after the
 * break's start date. (Rows before the break, and rows already logged, are
 * left exactly where they are; the caller excludes those before calling.)
 *
 * Each row's weekday-of-week is permanently fixed by its session's `order`
 * (blockSchedule assigned it from `weekdayLayout` once, at creation time) —
 * this keeps that mapping, so a Monday main-lift day is still a Monday
 * main-lift day once training resumes. What moves is which WEEK a row falls
 * in: every row's original week is identified by subtracting its own fixed
 * weekday offset from its date (giving that week's Monday), the distinct
 * weeks are renumbered 0, 1, 2, … in order, and each row is re-anchored to
 * `resumeMondayAfterBreak(breakEnd)` at `weekNumber * 7 + weekdayOffset` days
 * out. That preserves the exact number of weeks between any two affected
 * sessions — the whole remaining timeline just slides later — while
 * guaranteeing the earliest surviving week starts on the resume Monday.
 */
export function shiftPastBreak(
  rows: BreakAffectedRow[],
  breakEnd: Date,
  sessionsPerWeek: number,
): Array<{ id: string; date: string }> {
  const layout = weekdayLayout(sessionsPerWeek);
  const resumeMonday = resumeMondayAfterBreak(breakEnd);

  // Guards against a row whose session.order doesn't fit the current layout
  // (e.g. the program's session count changed after this row was scheduled)
  // rather than indexing past the array and landing on `undefined`.
  const weekdayFor = (order: number): number =>
    layout.length > 0 ? layout[((order % layout.length) + layout.length) % layout.length] : 0;

  const weekMondayKeyFor = (row: BreakAffectedRow): string =>
    dateKey(addDays(parseDateKey(row.date), -weekdayFor(row.sessionOrder)));

  const distinctWeeksInOrder = Array.from(new Set(rows.map(weekMondayKeyFor))).sort();
  const weekNumberByMonday = new Map(distinctWeeksInOrder.map((key, i) => [key, i]));

  return rows.map((row) => {
    const weekNumber = weekNumberByMonday.get(weekMondayKeyFor(row)) ?? 0;
    const newDate = addDays(resumeMonday, weekNumber * 7 + weekdayFor(row.sessionOrder));
    return { id: row.id, date: dateKey(newDate) };
  });
}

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

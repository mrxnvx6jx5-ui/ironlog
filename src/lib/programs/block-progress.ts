/**
 * What's left in the block.
 *
 * The what's-left overlay answers "how much more of *this workout*". Standing
 * mid-session, the other question is "how much more of this *block*" — how far
 * through the six weeks am I, what's still to come this week, did I miss
 * Tuesday. Answering it used to mean leaving the workout for the calendar,
 * which is exactly the trip the overlay exists to avoid.
 *
 * Built as data from the schedule the calendar already serves, so the screen
 * showing it stays a read-only layer: nothing here writes, and nothing the
 * athlete has logged is touched by looking.
 *
 * Scoped to one program on purpose. Two blocks running at once each have their
 * own week count, and merging them produces a "week 3 of 6" that is true of
 * neither.
 */

export type ScheduledRow = {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  sessionId: string;
  sessionName: string;
  programName: string | null;
  completed: boolean;
  week: number | null;
  totalWeeks: number | null;
  focus: string | null;
};

export type BlockSession = {
  id: string;
  date: string;
  sessionName: string;
  week: number | null;
  focus: string | null;
  completed: boolean;
  /** Scheduled before today and never logged. */
  missed: boolean;
  isToday: boolean;
};

export type BlockProgress = {
  programName: string | null;
  /** Where today sits in the block, when the plan says. */
  week: number | null;
  totalWeeks: number | null;
  focus: string | null;
  sessionsDone: number;
  sessionsTotal: number;
  /** Still to do this week, today included. */
  remainingThisWeek: number;
  /** Scheduled and missed — past, never logged. Worth seeing, not scolding. */
  missed: number;
  /** Everything not yet done, soonest first. */
  upcoming: BlockSession[];
};

/** The Monday-based week key a date falls in, so "this week" means the same
 *  thing here as it does on the calendar. */
function weekStartKey(dateKey: string): string {
  const d = new Date(`${dateKey}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return dateKey;
  // getUTCDay: 0 = Sunday. Shift so Monday starts the week.
  const shift = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - shift);
  return d.toISOString().slice(0, 10);
}

/**
 * Reduce the schedule to what's left in one block.
 *
 * `todayKey` is passed in rather than read from the clock so this stays pure
 * and testable, and so it can honour the athlete's timezone — the caller
 * already knows it.
 *
 * The program is chosen by the session being trained where possible: mid-
 * workout, the block that matters is the one this workout belongs to, not
 * whichever program sorts first.
 */
export function blockProgress(
  rows: ScheduledRow[],
  todayKey: string,
  { sessionId, limit = 8 }: { sessionId?: string | null; limit?: number } = {},
): BlockProgress | null {
  if (!Array.isArray(rows) || rows.length === 0) return null;

  const anchor = sessionId ? rows.find((r) => r.sessionId === sessionId) : null;
  const programName = anchor?.programName ?? rows[0]?.programName ?? null;
  const mine = rows.filter((r) => r.programName === programName);
  if (mine.length === 0) return null;

  const thisWeek = weekStartKey(todayKey);
  const sorted = [...mine].sort((a, b) => a.date.localeCompare(b.date));

  const sessions: BlockSession[] = sorted.map((r) => {
    const day = r.date.slice(0, 10);
    return {
      id: r.id,
      date: day,
      sessionName: r.sessionName,
      week: r.week,
      focus: r.focus,
      completed: r.completed,
      missed: !r.completed && day < todayKey,
      isToday: day === todayKey,
    };
  });

  // Today's row is the most reliable statement of which week the block is in;
  // failing that, the nearest scheduled day going forward.
  const current =
    sessions.find((s) => s.isToday) ?? sessions.find((s) => s.date >= todayKey) ?? sessions[sessions.length - 1];

  return {
    programName,
    week: current?.week ?? null,
    totalWeeks: sessions.find((s) => s.week !== null)
      ? sorted.find((r) => r.totalWeeks !== null)?.totalWeeks ?? null
      : null,
    focus: current?.focus ?? null,
    sessionsDone: sessions.filter((s) => s.completed).length,
    sessionsTotal: sessions.length,
    remainingThisWeek: sessions.filter(
      (s) => !s.completed && !s.missed && weekStartKey(s.date) === thisWeek,
    ).length,
    missed: sessions.filter((s) => s.missed).length,
    // Missed sessions stay in the list — they are part of what's left of the
    // block, and hiding them makes the count and the list disagree.
    upcoming: sessions.filter((s) => !s.completed).slice(0, limit),
  };
}

/** "Thu 28 Aug" — short enough for a list, unambiguous about the day. */
export function shortDate(dateKey: string): string {
  const d = new Date(`${dateKey}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return dateKey;
  return d.toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

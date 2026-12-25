/**
 * UI refactor Step 0 (docs/ui-refactor.md): invented data for the
 * /dev/today-preview page, matching the shape GET /api/schedule returns (see
 * the `Scheduled` / `ProgramBreakRow` types in
 * src/app/(dashboard)/today/page.tsx).
 */

export type DevScheduled = {
  id: string; date: string; sessionId: string; sessionName: string;
  programName: string | null; completed: boolean;
  week: number | null; totalWeeks: number | null;
  focus: string | null; focusDetail: string | null;
  workoutLogId: string | null;
};

export type DevBreak = {
  id: string; programId: string; programName: string | null;
  startDate: string; endDate: string; reason: string | null; resumesOn: string;
};

/** "today" as the preview's own code sees it — kept in one place so every
 *  fixture below agrees on what date `today` is. */
export function todayKey(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

const base = (over: Partial<DevScheduled>): DevScheduled => ({
  id: "dev-sched-1",
  date: todayKey(),
  sessionId: "dev-session-mixed",
  sessionName: "Full Body — Strength Day",
  programName: "Strength Block — Week 4",
  completed: false,
  week: 4,
  totalWeeks: 8,
  focus: "Lower body strength",
  focusDetail: null,
  workoutLogId: null,
  ...over,
});

export const TODAY_STATES: Record<string, { scheduled: DevScheduled[]; breaks: DevBreak[] }> = {
  // One session, not started — the default state, and what problem #10 is about.
  normal: { scheduled: [base({})], breaks: [] },

  // The same card with a session name too long to sit beside both buttons —
  // the exact squeeze problem #10 describes.
  "long-name": {
    scheduled: [
      base({
        id: "dev-sched-long",
        sessionName: "Lower Body Strength — Back Squat, Romanian Deadlift & Accessories",
      }),
    ],
    breaks: [],
  },

  // Already done today — Summary/Redo instead of Add to calendar/Start.
  completed: {
    scheduled: [base({ id: "dev-sched-done", completed: true, workoutLogId: "dev-log-1" })],
    breaks: [],
  },

  // Two sessions on the same day (two programs colliding) — each with its own
  // week/focus banner.
  "two-sessions": {
    scheduled: [
      base({ id: "dev-sched-a", sessionName: "Upper Body Push", programName: "Strength Block — Week 4" }),
      base({
        id: "dev-sched-b", sessionId: "dev-session-b", sessionName: "Conditioning Finisher",
        programName: "Conditioning — Week 2", week: 2, totalWeeks: 6, focus: "Aerobic base",
      }),
    ],
    breaks: [],
  },

  // Nothing scheduled, no break — the recovery-day empty state.
  rest: { scheduled: [], breaks: [] },

  // On a program break.
  break: {
    scheduled: [],
    breaks: [
      {
        id: "dev-break-1", programId: "dev-program-1", programName: "Strength Block — Week 4",
        startDate: todayKey(), endDate: todayKey(), reason: "deload", resumesOn: todayKey(),
      },
    ],
  },
};

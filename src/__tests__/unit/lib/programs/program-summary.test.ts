import { describe, expect, it } from "vitest";
import {
  averageFeedback,
  buildProgramScheduleRows,
  earliestDate,
  formatTrainingTime,
  newPersonalBests,
  programBlockStart,
  programStatus,
  programWeekInfo,
  summariseProgramTotals,
  summaryAsOfDate,
  type FeedbackRow,
  type ProgramWorkout,
} from "@/lib/programs/program-summary";
import type { HistorySet, HistoryWorkout } from "@/lib/history/stats";
import type { WeekFocus } from "@/lib/programs/week-focus";

/**
 * What a block adds up to — pinned for both halves of the feature: a program
 * still running, measured against a schedule that exists, and one long since
 * completed or archived, measured against nothing but its own history.
 */

const set = (over: Partial<HistorySet> = {}): HistorySet => ({
  exerciseName: "Back Squat", setNumber: 1, reps: 5, load: 100, rpe: null, ...over,
});
const workout = (over: Partial<HistoryWorkout> = {}): HistoryWorkout => ({
  id: "w1", date: "2026-01-05T09:00:00.000Z", notes: null, sessionName: null, feedback: null, sets: [], ...over,
});
const programWorkout = (over: Partial<ProgramWorkout> = {}): ProgramWorkout => ({
  ...workout(), durationSeconds: 3600, ...over,
});
const WEEKS: WeekFocus[] = [
  { week: 1, label: "Accumulation", detail: "Build volume." },
  { week: 2, label: "Accumulation", detail: "Add a set." },
  { week: 3, label: "Intensification", detail: "Add load." },
  { week: 4, label: "Deload", detail: "Back off." },
];

describe("programStatus", () => {
  it("is archived whenever isArchived is set, regardless of the others", () => {
    expect(programStatus({ isActive: true, isArchived: true, completedAt: null })).toBe("archived");
    expect(programStatus({ isActive: false, isArchived: true, completedAt: "2026-01-01" })).toBe("archived");
  });

  it("is completed once completedAt is set and it isn't archived", () => {
    expect(programStatus({ isActive: false, isArchived: false, completedAt: "2026-01-01" })).toBe("completed");
  });

  it("is active while running", () => {
    expect(programStatus({ isActive: true, isArchived: false, completedAt: null })).toBe("active");
  });

  it("is inactive when it was never started — not the same thing as completed", () => {
    expect(programStatus({ isActive: false, isArchived: false, completedAt: null })).toBe("inactive");
  });
});

describe("earliestDate / programBlockStart", () => {
  it("takes the earliest of several dates, tolerating full timestamps", () => {
    expect(earliestDate(["2026-02-01", "2026-01-15T09:00:00Z", "2026-03-01"])).toBe("2026-01-15");
  });

  it("ignores null, undefined and unparseable entries", () => {
    expect(earliestDate([null, undefined, "not a date", "2026-01-15"])).toBe("2026-01-15");
  });

  it("is null when nothing usable was given", () => {
    expect(earliestDate([null, "garbage"])).toBeNull();
  });

  it("prefers the earliest scheduled-or-logged day over creation", () => {
    const start = programBlockStart(["2026-02-01"], ["2026-01-20T08:00:00Z"], "2026-01-01T00:00:00.000Z");
    expect(start).toBe("2026-01-20");
  });

  it("falls back to createdAt once the schedule is gone — the completed/archived case", () => {
    // Completing or archiving a program deletes its ScheduledSession rows, and
    // a program can be archived before it was ever trained.
    expect(programBlockStart([], [], "2026-01-01T00:00:00.000Z")).toBe("2026-01-01");
  });
});

describe("summaryAsOfDate", () => {
  it("reads a completed program as of the day it was completed", () => {
    expect(summaryAsOfDate("completed", "2026-03-01T00:00:00.000Z", "2026-02-20", "2026-04-01")).toBe("2026-03-01");
  });

  it("reads a running program as of today", () => {
    expect(summaryAsOfDate("active", null, "2026-02-20", "2026-04-01")).toBe("2026-04-01");
  });

  it("reads an inactive (never-started) program as of today too", () => {
    expect(summaryAsOfDate("inactive", null, null, "2026-04-01")).toBe("2026-04-01");
  });

  it("reads an archived-without-completing program as of its last trained day", () => {
    // The archive button doesn't stamp completedAt, so freezing on "today"
    // would make the week count keep climbing after nobody is training it.
    expect(summaryAsOfDate("archived", null, "2026-02-20", "2026-04-01")).toBe("2026-02-20");
  });

  it("falls back to today for an archived program that was never trained", () => {
    expect(summaryAsOfDate("archived", null, null, "2026-04-01")).toBe("2026-04-01");
  });
});

describe("programWeekInfo", () => {
  it("labels the week from a declared plan", () => {
    const info = programWeekInfo("2026-01-15", "2026-01-01", WEEKS);
    expect(info).toEqual({ week: 3, totalWeeks: 4, focus: "Intensification", detail: "Add load." });
  });

  it("falls back to a bare week count when there's no plan to read", () => {
    const info = programWeekInfo("2026-01-15", "2026-01-01", []);
    expect(info.week).toBe(3);
    expect(info.totalWeeks).toBeNull();
    expect(info.focus).toBeNull();
  });

  it("falls back to a bare count when the plan doesn't cover this many weeks", () => {
    // Week 6 of a 4-week declared plan — trained on past what was written down.
    const info = programWeekInfo("2026-02-05", "2026-01-01", WEEKS);
    expect(info.week).toBe(6);
    expect(info.totalWeeks).toBeNull();
  });

  it("is entirely null before the block starts", () => {
    const info = programWeekInfo("2025-12-01", "2026-01-01", WEEKS);
    expect(info).toEqual({ week: null, totalWeeks: null, focus: null, detail: null });
  });
});

describe("buildProgramScheduleRows", () => {
  const names = new Map([["sess-1", "Lower A"], ["sess-2", "Upper A"]]);

  it("marks a row completed when a log matches its session and day", () => {
    const rows = buildProgramScheduleRows(
      "Block 1", names,
      [{ id: "sched-1", sessionId: "sess-1", date: "2026-01-05" }],
      [{ sessionId: "sess-1", date: "2026-01-05T02:00:00.000Z" }],
      "Australia/Sydney", [], "2026-01-01",
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ sessionId: "sess-1", sessionName: "Lower A", programName: "Block 1", completed: true });
  });

  it("leaves a row incomplete when nothing was logged against it", () => {
    const rows = buildProgramScheduleRows(
      "Block 1", names,
      [{ id: "sched-1", sessionId: "sess-1", date: "2026-01-05" }],
      [],
      null, [], "2026-01-01",
    );
    expect(rows[0].completed).toBe(false);
  });

  it("drops a scheduled row whose session no longer belongs to the program", () => {
    // A session removed from the program after being scheduled — the row
    // shouldn't misattribute a stray day to a program it no longer belongs to.
    const rows = buildProgramScheduleRows(
      "Block 1", names,
      [{ id: "sched-1", sessionId: "sess-gone", date: "2026-01-05" }],
      [],
      null, [], "2026-01-01",
    );
    expect(rows).toHaveLength(0);
  });

  it("carries the week and focus for each row's day", () => {
    const rows = buildProgramScheduleRows(
      "Block 1", names,
      [{ id: "sched-1", sessionId: "sess-1", date: "2026-01-15" }],
      [],
      null, WEEKS, "2026-01-01",
    );
    expect(rows[0].week).toBe(3);
    expect(rows[0].focus).toBe("Intensification");
  });
});

describe("summariseProgramTotals", () => {
  it("adds sets, volume, time and distinct exercises across the block", () => {
    const totals = summariseProgramTotals([
      programWorkout({ date: "2026-01-05", durationSeconds: 3000, sets: [set({ reps: 5, load: 100 }), set({ exerciseName: "Bench Press", reps: 5, load: 60 })] }),
      programWorkout({ date: "2026-01-12", durationSeconds: 2700, sets: [set({ reps: 5, load: 102.5 })] }),
    ]);
    expect(totals.sessionsTrained).toBe(2);
    expect(totals.totalSets).toBe(3);
    expect(totals.totalVolume).toBe(Math.round(5 * 100 + 5 * 60 + 5 * 102.5)); // 1312.5 -> 1313
    expect(totals.totalDurationSeconds).toBe(5700);
    expect(totals.distinctExercises).toBe(2);
  });

  it("takes the earliest and latest trained days, not the log order", () => {
    const totals = summariseProgramTotals([
      programWorkout({ date: "2026-01-12" }),
      programWorkout({ date: "2026-01-05" }),
    ]);
    expect(totals.firstTrainedDate).toBe("2026-01-05");
    expect(totals.lastTrainedDate).toBe("2026-01-12");
  });

  it("is honestly empty for a block with no logged workouts", () => {
    const totals = summariseProgramTotals([]);
    expect(totals).toEqual({
      sessionsTrained: 0, totalSets: 0, totalVolume: 0, totalDurationSeconds: 0,
      distinctExercises: 0, firstTrainedDate: null, lastTrainedDate: null,
    });
  });

  it("treats a missing duration as zero rather than NaN", () => {
    const totals = summariseProgramTotals([programWorkout({ durationSeconds: null })]);
    expect(totals.totalDurationSeconds).toBe(0);
  });
});

describe("formatTrainingTime", () => {
  it("drops the hours when there are none", () => {
    expect(formatTrainingTime(45 * 60)).toBe("45m");
  });

  it("drops the minutes when the hours land exactly", () => {
    expect(formatTrainingTime(2 * 3600)).toBe("2h");
  });

  it("shows both once a block runs to real hours", () => {
    expect(formatTrainingTime(12 * 3600 + 40 * 60)).toBe("12h 40m");
  });

  it("floors a negative or garbage value to zero rather than showing one", () => {
    expect(formatTrainingTime(-100)).toBe("0m");
  });
});

describe("newPersonalBests", () => {
  it("credits an exercise the block pushed past its prior best", () => {
    const prior = [workout({ sets: [set({ load: 100, reps: 5 })] })]; // best1RM ~116.7
    const block = [workout({ sets: [set({ load: 110, reps: 5 })] })]; // best1RM ~128.3
    const pbs = newPersonalBests(block, prior);
    expect(pbs).toHaveLength(1);
    expect(pbs[0].exerciseName).toBe("Back Squat");
    expect(pbs[0].blockBest1RM).toBeGreaterThan(pbs[0].priorBest1RM);
  });

  it("excludes an exercise merely repeated at its existing ceiling", () => {
    const prior = [workout({ sets: [set({ load: 100, reps: 5 })] })];
    const block = [workout({ sets: [set({ load: 100, reps: 5 })] })];
    expect(newPersonalBests(block, prior)).toHaveLength(0);
  });

  it("credits every rep logged when there is no prior history at all", () => {
    const block = [workout({ sets: [set({ load: 40, reps: 10 })] })];
    const pbs = newPersonalBests(block, []);
    expect(pbs).toHaveLength(1);
    expect(pbs[0].priorBest1RM).toBe(0);
  });

  it("ranks the biggest lift first", () => {
    const block = [workout({ sets: [
      set({ exerciseName: "Deadlift", load: 180, reps: 3 }),
      set({ exerciseName: "Bicep Curl", load: 14, reps: 10 }),
    ] })];
    const pbs = newPersonalBests(block, []);
    expect(pbs.map((p) => p.exerciseName)).toEqual(["Deadlift", "Bicep Curl"]);
  });
});

describe("averageFeedback", () => {
  const row = (over: Partial<FeedbackRow> = {}): FeedbackRow => ({
    energyLevel: 4, sleepQuality: 3, soreness: 2, motivation: 4, perceivedDifficulty: 3, ...over,
  });

  it("averages each field across the block", () => {
    const avg = averageFeedback([row({ energyLevel: 4 }), row({ energyLevel: 2 })]);
    expect(avg?.count).toBe(2);
    expect(avg?.avgEnergy).toBe(3);
  });

  it("is null for a block with no feedback logged, not a false zero", () => {
    expect(averageFeedback([])).toBeNull();
  });

  it("averages a field over only the check-ins that answered it", () => {
    // One athlete skipping the sleep question shouldn't drag the average down
    // by counting their silence as a zero.
    const avg = averageFeedback([row({ sleepQuality: 5 }), row({ sleepQuality: null })]);
    expect(avg?.avgSleep).toBe(5);
  });
});

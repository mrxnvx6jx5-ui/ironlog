import { describe, expect, it } from "vitest";
import {
  axisTicks,
  buildAdherenceSeries,
  midpointReps,
  prescribedVolume,
  summarise,
  toStackedBars,
  type LoggedSet,
  type Prescription,
  type ScheduledOccurrence,
} from "@/lib/progress/adherence";

const SYDNEY = "Australia/Sydney";

function prescription(over: Partial<Prescription> = {}): Prescription {
  return {
    sessionId: "sess-1",
    sessionName: "Lower A",
    programName: "Block 1",
    sets: 4,
    reps: "5",
    loadTarget: 80,
    restSeconds: 180,
    role: "core",
    ...over,
  };
}

function loggedSets(n: number, over: Partial<LoggedSet> = {}): LoggedSet[] {
  return Array.from({ length: n }, () => ({
    sessionId: "sess-1",
    timestamp: "2026-08-13T09:00:00.000Z",
    reps: 5,
    load: 80,
    ...over,
  }));
}

describe("midpointReps", () => {
  it("reads a plain count", () => {
    expect(midpointReps("8")).toBe(8);
  });

  it("takes the midpoint of a range", () => {
    expect(midpointReps("8-10")).toBe(9);
  });

  it("contributes nothing for text with no number", () => {
    // "AMRAP" has no defined rep count; guessing one would fabricate volume.
    expect(midpointReps("AMRAP")).toBe(0);
    expect(midpointReps("")).toBe(0);
  });

  it("reads the number out of a time prescription", () => {
    expect(midpointReps("30s")).toBe(30);
  });
});

describe("prescribedVolume", () => {
  it("is sets × reps × load", () => {
    expect(prescribedVolume(prescription({ sets: 4, reps: "5", loadTarget: 80 }))).toBe(1600);
  });

  it("is zero without a target load, rather than a volume of zero-weight sets", () => {
    expect(prescribedVolume(prescription({ loadTarget: null }))).toBe(0);
    expect(prescribedVolume(prescription({ loadTarget: 0 }))).toBe(0);
  });
});

describe("buildAdherenceSeries", () => {
  const occurrences: ScheduledOccurrence[] = [
    { sessionId: "sess-1", date: "2026-08-13" },
    { sessionId: "sess-1", date: "2026-08-20" },
  ];

  it("pairs each scheduled occurrence with what was logged that day", () => {
    const series = buildAdherenceSeries([prescription()], occurrences, loggedSets(4), SYDNEY);
    expect(series).toHaveLength(2);
    expect(series[0]).toMatchObject({
      date: "2026-08-13", programmedSets: 4, completedSets: 4, missedSets: 0, extraSets: 0,
    });
    // Second occurrence hasn't been trained.
    expect(series[1]).toMatchObject({ date: "2026-08-20", completedSets: 0, missedSets: 4 });
  });

  it("counts a shortfall as missed", () => {
    const series = buildAdherenceSeries([prescription({ sets: 4 })], occurrences, loggedSets(3), SYDNEY);
    expect(series[0]).toMatchObject({ completedSets: 3, missedSets: 1, extraSets: 0 });
  });

  it("counts work beyond the prescription as extra, not as over-completion", () => {
    const series = buildAdherenceSeries([prescription({ sets: 4 })], occurrences, loggedSets(6), SYDNEY);
    expect(series[0]).toMatchObject({ completedSets: 6, missedSets: 0, extraSets: 2 });
  });

  it("credits an early-morning session to the day it was scheduled", () => {
    // 06:54 on the 13th in Sydney is 20:54 on the 12th UTC — the bug that made
    // the calendar show finished sessions as outstanding.
    const early = loggedSets(4, { timestamp: "2026-08-12T20:54:00.000Z" });
    const series = buildAdherenceSeries([prescription()], occurrences, early, SYDNEY);
    expect(series[0]).toMatchObject({ date: "2026-08-13", completedSets: 4 });
  });

  it("does not credit a session to a day it wasn't trained", () => {
    // One workout must not light up every occurrence of a repeating session.
    const series = buildAdherenceSeries([prescription()], occurrences, loggedSets(4), SYDNEY);
    expect(series[1].completedSets).toBe(0);
  });

  it("ignores sets logged against a different session", () => {
    const elsewhere = loggedSets(4, { sessionId: "sess-other" });
    const series = buildAdherenceSeries([prescription()], occurrences, elsewhere, SYDNEY);
    expect(series[0].completedSets).toBe(0);
  });

  it("skips occurrences of sessions that don't contain the exercise", () => {
    const occ = [...occurrences, { sessionId: "sess-2", date: "2026-08-14" }];
    const series = buildAdherenceSeries([prescription()], occ, [], SYDNEY);
    expect(series.map((p) => p.date)).toEqual(["2026-08-13", "2026-08-20"]);
  });

  it("sums a prescription appearing twice in one session", () => {
    const twice = [prescription({ sets: 3 }), prescription({ sets: 2 })];
    const series = buildAdherenceSeries(twice, [occurrences[0]], [], SYDNEY);
    expect(series[0].programmedSets).toBe(5);
  });

  it("returns bars in date order regardless of input order", () => {
    const shuffled = [occurrences[1], occurrences[0]];
    const series = buildAdherenceSeries([prescription()], shuffled, [], SYDNEY);
    expect(series.map((p) => p.date)).toEqual(["2026-08-13", "2026-08-20"]);
  });

  it("computes completed volume from what was actually lifted", () => {
    const heavier = loggedSets(2, { reps: 5, load: 100 });
    const series = buildAdherenceSeries([prescription()], occurrences, heavier, SYDNEY);
    expect(series[0].completedVolume).toBe(1000);
    expect(series[0].programmedVolume).toBe(1600);
  });

  it("is empty when nothing is scheduled", () => {
    expect(buildAdherenceSeries([prescription()], [], loggedSets(4), SYDNEY)).toEqual([]);
  });
});

describe("summarise", () => {
  const occurrences: ScheduledOccurrence[] = [
    { sessionId: "sess-1", date: "2026-08-13" },
    { sessionId: "sess-1", date: "2026-08-20" },
  ];

  it("excludes sessions that haven't come due yet", () => {
    // Six planned, one trained, five still ahead. Counting the future as
    // missed would report 17% on the first day of a block.
    const many = Array.from({ length: 6 }, (_, i) => ({
      sessionId: "sess-1", date: `2026-08-${String(13 + i * 7).padStart(2, "0")}`,
    }));
    const series = buildAdherenceSeries(
      [prescription({ sets: 3 })], many, loggedSets(3), SYDNEY, "2026-08-16",
    );
    const s = summarise(series);
    expect(s.sessionsPlanned).toBe(1);
    expect(s.sessionsUpcoming).toBe(5);
    expect(s.adherencePct).toBe(100);
  });

  it("counts a past occurrence that was skipped", () => {
    const series = buildAdherenceSeries(
      [prescription({ sets: 3 })],
      [{ sessionId: "sess-1", date: "2026-08-10" }],
      [], SYDNEY, "2026-08-16",
    );
    expect(series[0]).toMatchObject({ isUpcoming: false, missedSets: 3 });
    expect(summarise(series).adherencePct).toBe(0);
  });

  it("does not mark a future occurrence as missed", () => {
    const series = buildAdherenceSeries(
      [prescription({ sets: 3 })],
      [{ sessionId: "sess-1", date: "2026-08-25" }],
      [], SYDNEY, "2026-08-16",
    );
    expect(series[0]).toMatchObject({ isUpcoming: true, missedSets: 0 });
    expect(summarise(series).adherencePct).toBeNull();
  });

  it("totals across the series", () => {
    const series = buildAdherenceSeries([prescription({ sets: 4 })], occurrences, loggedSets(3), SYDNEY);
    expect(summarise(series)).toEqual({
      programmedSets: 8, completedSets: 3, adherencePct: 38,
      sessionsPlanned: 2, sessionsTrained: 1, sessionsUpcoming: 0,
    });
  });

  it("reports over 100% rather than clamping, because that is real information", () => {
    const series = buildAdherenceSeries([prescription({ sets: 2 })], [occurrences[0]], loggedSets(3), SYDNEY);
    expect(summarise(series).adherencePct).toBe(150);
  });

  it("has no percentage when nothing was programmed", () => {
    expect(summarise([]).adherencePct).toBeNull();
  });
});

describe("toStackedBars", () => {
  it("scales every bar against the tallest so heights stay comparable", () => {
    const points = [
      { date: "a", sessionName: "s", programmedSets: 10, completedSets: 5, extraSets: 0, missedSets: 5, programmedVolume: 0, completedVolume: 0, isUpcoming: false },
      { date: "b", sessionName: "s", programmedSets: 2, completedSets: 2, extraSets: 0, missedSets: 0, programmedVolume: 0, completedVolume: 0, isUpcoming: false },
    ];
    const { bars, max } = toStackedBars(points);
    expect(max).toBe(10);
    expect(bars[0].completed).toBeCloseTo(0.5);
    // Scaled per-bar this would be 1.0 and look identical to a full 10-set day.
    expect(bars[1].completed).toBeCloseTo(0.2);
  });

  it("never stacks past the taller of programmed and completed", () => {
    const points = [
      { date: "a", sessionName: "s", programmedSets: 4, completedSets: 6, extraSets: 2, missedSets: 0, programmedVolume: 0, completedVolume: 0, isUpcoming: false },
    ];
    const { bars } = toStackedBars(points);
    expect(bars[0].completed + bars[0].missed + bars[0].extra).toBeCloseTo(1);
  });

  it("handles an all-zero series without dividing by zero", () => {
    const points = [
      { date: "a", sessionName: "s", programmedSets: 0, completedSets: 0, extraSets: 0, missedSets: 0, programmedVolume: 0, completedVolume: 0, isUpcoming: false },
    ];
    const { bars, max } = toStackedBars(points);
    expect(max).toBe(0);
    expect(bars[0]).toMatchObject({ completed: 0, missed: 0, extra: 0 });
  });
});

describe("axisTicks", () => {
  it("gives a floor, midpoint and ceiling", () => {
    expect(axisTicks(10)).toEqual([0, 5, 10]);
  });

  it("doesn't crowd a tiny axis with a redundant midpoint", () => {
    expect(axisTicks(2)).toEqual([0, 2]);
    expect(axisTicks(0)).toEqual([0]);
  });
});

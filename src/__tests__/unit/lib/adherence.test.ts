import { describe, expect, it } from "vitest";
import {
  axisTicks,
  buildAdherenceSeries,
  chooseMetric,
  hasLoadTarget,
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

  it("numbers weeks 1-based off the earliest occurrence, for the chart's x-axis", () => {
    // 13 Aug, 20 Aug, 3 Sep — weeks 1, 2, 4 (27 Aug was skipped entirely, so
    // there is no bar for week 3 at all, not a zero-filled gap).
    const occ = [
      { sessionId: "sess-1", date: "2026-08-13" },
      { sessionId: "sess-1", date: "2026-08-20" },
      { sessionId: "sess-1", date: "2026-09-03" },
    ];
    const series = buildAdherenceSeries([prescription()], occ, [], SYDNEY);
    expect(series.map((p) => p.week)).toEqual([1, 2, 4]);
  });

  it("numbers weeks off the earliest occurrence even when it's given out of order", () => {
    const shuffled = [occurrences[1], occurrences[0]];
    const series = buildAdherenceSeries([prescription()], shuffled, [], SYDNEY);
    expect(series.map((p) => p.week)).toEqual([1, 2]);
  });
});

describe("buildAdherenceSeries with a progression ladder", () => {
  // The Exercise row's own loadTarget is a single standing number — the
  // live bug this covers: without the ladder, every bar reads the SAME
  // programmed load for the whole block, so neither the ramp nor a deload
  // week can show up on the chart no matter how the axis is scaled.
  const ladder = [
    { week: 1, load: 80, note: "4x5 @80kg" },
    { week: 2, load: 82.5, note: "4x6 @82.5kg" },
    { week: 3, load: 85, note: "4x6 @85kg" },
    { week: 4, load: 87.5, note: "4x8 @87.5kg" },
    { week: 5, load: 67.5, note: "deload 2x5 @67.5kg" },
  ];
  // Built from a real Date rather than padding "13 + i*7" into the day-of-
  // month field directly — that overflows past August's 31 days by week 4
  // and silently rolls into a date Date.parse reads as a different week.
  const fiveWeeks: ScheduledOccurrence[] = Array.from({ length: 5 }, (_, i) => ({
    sessionId: "sess-1",
    date: new Date(Date.UTC(2026, 7, 13 + i * 7)).toISOString().slice(0, 10),
  }));

  it("takes the week's own number from the ladder instead of the flat loadTarget", () => {
    const series = buildAdherenceSeries([prescription({ loadTarget: 80 })], fiveWeeks, [], SYDNEY, undefined, ladder);
    expect(series.map((p) => p.programmedLoad)).toEqual([80, 82.5, 85, 87.5, 67.5]);
  });

  it("shows the deload week's lighter number, not the standing load", () => {
    const series = buildAdherenceSeries([prescription({ loadTarget: 80 })], fiveWeeks, [], SYDNEY, undefined, ladder);
    const week5 = series.find((p) => p.week === 5)!;
    expect(week5.programmedLoad).toBe(67.5);
    expect(week5.programmedLoad).toBeLessThan(series[0].programmedLoad!);
  });

  it("falls back to the standing loadTarget for a week the ladder doesn't name", () => {
    const sixWeeks = [...fiveWeeks, { sessionId: "sess-1", date: "2026-09-17" }]; // week 6
    const series = buildAdherenceSeries([prescription({ loadTarget: 80 })], sixWeeks, [], SYDNEY, undefined, ladder);
    expect(series[5].programmedLoad).toBe(80);
  });

  it("falls back to the standing loadTarget when no ladder is passed at all", () => {
    const series = buildAdherenceSeries([prescription({ loadTarget: 80 })], fiveWeeks, [], SYDNEY);
    expect(series.every((p) => p.programmedLoad === 80)).toBe(true);
  });

  it("falls back for a bodyweight-anchored week the ladder leaves without a kg figure", () => {
    const bodyweightLadder = [{ week: 1, load: null, note: "5x4 bodyweight" }];
    const series = buildAdherenceSeries(
      [prescription({ loadTarget: null })], [fiveWeeks[0]], [], SYDNEY, undefined, bodyweightLadder,
    );
    expect(series[0].programmedLoad).toBeNull();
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

  it("reports achieved load against the prescription", () => {
    // The case from the brief: programmed 100kg, lifted 90kg.
    const series = buildAdherenceSeries(
      [prescription({ loadTarget: 100 })],
      [{ sessionId: "sess-1", date: "2026-08-13" }],
      loggedSets(3, { load: 90 }),
      SYDNEY, "2026-08-16",
    );
    expect(series[0]).toMatchObject({ programmedLoad: 100, completedLoad: 90, completedAvgLoad: 90 });
    const s = summarise(series);
    expect(s.loadAdherencePct).toBe(90);
    expect(s.latestProgrammedLoad).toBe(100);
    expect(s.latestCompletedLoad).toBe(90);
  });

  it("takes the heaviest set as the achieved load, and reports the average too", () => {
    const mixed = [
      ...loggedSets(1, { load: 100 }),
      ...loggedSets(2, { load: 90 }),
    ];
    const series = buildAdherenceSeries(
      [prescription({ loadTarget: 100 })],
      [{ sessionId: "sess-1", date: "2026-08-13" }],
      mixed, SYDNEY, "2026-08-16",
    );
    // Top set says the target was touched; the average shows most of the work
    // was under it. Both are surfaced rather than picking one and hiding it.
    expect(series[0].completedLoad).toBe(100);
    expect(series[0].completedAvgLoad).toBeCloseTo(93.3, 1);
  });

  it("averages load adherence per session rather than summing kilos", () => {
    // One good day must not cancel out two light ones.
    const occ = [
      { sessionId: "sess-1", date: "2026-08-10" },
      { sessionId: "sess-1", date: "2026-08-11" },
    ];
    const logged = [
      ...loggedSets(1, { load: 100, timestamp: "2026-08-09T22:00:00.000Z" }), // 10 Aug Sydney
      ...loggedSets(1, { load: 50, timestamp: "2026-08-10T22:00:00.000Z" }),  // 11 Aug Sydney
    ];
    const series = buildAdherenceSeries(
      [prescription({ loadTarget: 100 })], occ, logged, SYDNEY, "2026-08-16",
    );
    expect(summarise(series).loadAdherencePct).toBe(75); // (100% + 50%) / 2
  });

  it("has no load percentage for bodyweight work rather than reporting zero", () => {
    const series = buildAdherenceSeries(
      [prescription({ loadTarget: null })],
      [{ sessionId: "sess-1", date: "2026-08-13" }],
      loggedSets(3, { load: 0 }), SYDNEY, "2026-08-16",
    );
    expect(series[0].programmedLoad).toBeNull();
    expect(summarise(series).loadAdherencePct).toBeNull();
  });

  it("totals across the series", () => {
    const series = buildAdherenceSeries([prescription({ sets: 4 })], occurrences, loggedSets(3), SYDNEY);
    expect(summarise(series)).toEqual({
      programmedSets: 8, completedSets: 3, adherencePct: 38,
      sessionsPlanned: 2, sessionsTrained: 1, sessionsUpcoming: 0,
      loadAdherencePct: 100, latestProgrammedLoad: 80, latestCompletedLoad: 80,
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

describe("chooseMetric", () => {
  const occ = [{ sessionId: "sess-1", date: "2026-08-13" }];

  it("uses load when the programming prescribes one", () => {
    const series = buildAdherenceSeries([prescription({ loadTarget: 100 })], occ, [], SYDNEY);
    expect(hasLoadTarget(series)).toBe(true);
    expect(chooseMetric(series)).toBe("load");
  });

  it("falls back to sets for bodyweight work, which has no target weight", () => {
    const series = buildAdherenceSeries([prescription({ loadTarget: null })], occ, [], SYDNEY);
    expect(chooseMetric(series)).toBe("sets");
  });
});

describe("toStackedBars in kilos", () => {
  const occ = [{ sessionId: "sess-1", date: "2026-08-13" }];

  it("splits the bar at the achieved load, with the axis at 120% of the programmed load", () => {
    const series = buildAdherenceSeries(
      [prescription({ loadTarget: 100 })], occ, loggedSets(3, { load: 90 }), SYDNEY, "2026-08-16",
    );
    const { bars, max, unit } = toStackedBars(series, "load");
    expect(unit).toBe("kg");
    expect(max).toBe(120);
    expect(bars[0].completed).toBeCloseTo(90 / 120);
    expect(bars[0].missed).toBeCloseTo(10 / 120);
    expect(bars[0].extra).toBe(0);
  });

  it("widens the axis past 120% only when a real lift exceeds that headroom", () => {
    const series = buildAdherenceSeries(
      [prescription({ loadTarget: 100 })], occ, loggedSets(1, { load: 130 }), SYDNEY, "2026-08-16",
    );
    const { bars, max } = toStackedBars(series, "load");
    // 120% of 100 is 120, but the lift itself hit 130 — the axis follows it
    // rather than clipping the bar off the top of the chart.
    expect(max).toBe(130);
    expect(bars[0].extra).toBeCloseTo(30 / 130);
  });

  it("keeps the 120%-of-programmed axis when the lift falls short of that headroom", () => {
    const series = buildAdherenceSeries(
      [prescription({ loadTarget: 100 })], occ, loggedSets(1, { load: 110 }), SYDNEY, "2026-08-16",
    );
    const { bars, max } = toStackedBars(series, "load");
    expect(max).toBe(120);
    expect(bars[0].extra).toBeCloseTo(10 / 120);
  });

  it("scales a multi-week series off the heaviest WEEK PROGRAMMED, not off what got lifted", () => {
    // A ramp from 100kg to 130kg across three weeks, with a lighter deload
    // week logged exactly as prescribed — the axis should read 130*1.2=156,
    // regardless of a light early week's actual lift.
    const occ3 = [
      { sessionId: "sess-1", date: "2026-08-13" },
      { sessionId: "sess-1", date: "2026-08-20" },
      { sessionId: "sess-1", date: "2026-08-27" },
    ];
    const series = buildAdherenceSeries(
      [prescription({ loadTarget: 100 })],
      occ3,
      [], SYDNEY, "2026-08-10", // nothing logged yet; programmedLoad alone drives this
    );
    // buildAdherenceSeries takes one prescription per call in this helper, so
    // drive the per-occurrence programmed load directly instead.
    const ramped = series.map((p, i) => ({ ...p, programmedLoad: [100, 115, 130][i] ?? p.programmedLoad }));
    const { max } = toStackedBars(ramped, "load");
    expect(max).toBe(156);
  });

  it("shows no shortfall for a session that isn't due yet", () => {
    const series = buildAdherenceSeries(
      [prescription({ loadTarget: 100 })],
      [{ sessionId: "sess-1", date: "2026-08-25" }], [], SYDNEY, "2026-08-16",
    );
    expect(toStackedBars(series, "load").bars[0].missed).toBe(0);
  });
});

describe("toStackedBars", () => {
  it("scales every bar against the tallest so heights stay comparable", () => {
    const points = [
      { date: "a", week: 1, sessionName: "s", programmedSets: 10, completedSets: 5, extraSets: 0, missedSets: 5, programmedVolume: 0, completedVolume: 0, programmedLoad: null, completedLoad: null, completedAvgLoad: null, isUpcoming: false },
      { date: "b", week: 1, sessionName: "s", programmedSets: 2, completedSets: 2, extraSets: 0, missedSets: 0, programmedVolume: 0, completedVolume: 0, programmedLoad: null, completedLoad: null, completedAvgLoad: null, isUpcoming: false },
    ];
    const { bars, max } = toStackedBars(points);
    expect(max).toBe(10);
    expect(bars[0].completed).toBeCloseTo(0.5);
    // Scaled per-bar this would be 1.0 and look identical to a full 10-set day.
    expect(bars[1].completed).toBeCloseTo(0.2);
  });

  it("never stacks past the taller of programmed and completed", () => {
    const points = [
      { date: "a", week: 1, sessionName: "s", programmedSets: 4, completedSets: 6, extraSets: 2, missedSets: 0, programmedVolume: 0, completedVolume: 0, programmedLoad: null, completedLoad: null, completedAvgLoad: null, isUpcoming: false },
    ];
    const { bars } = toStackedBars(points);
    expect(bars[0].completed + bars[0].missed + bars[0].extra).toBeCloseTo(1);
  });

  it("handles an all-zero series without dividing by zero", () => {
    const points = [
      { date: "a", week: 1, sessionName: "s", programmedSets: 0, completedSets: 0, extraSets: 0, missedSets: 0, programmedVolume: 0, completedVolume: 0, programmedLoad: null, completedLoad: null, completedAvgLoad: null, isUpcoming: false },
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

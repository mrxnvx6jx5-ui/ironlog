import { describe, expect, it } from "vitest";
import { planSections, upcomingWeeks, weeklyPlanFor } from "@/lib/programs/weekly-plan";

/** The athlete's actual Block 1 progression text, verbatim. */
const REAL =
  "Overload via load/reps, one variable at a time, halved increments for the 35-49 band. " +
  "DEADLIFT (Lower B main, anchor est1RM 148.5kg): Wk1 3x5 @122.5kg (~82%); Wk2 3x5 @127.5kg; " +
  "Wk3 4x4 @130kg (~87.5%, top load held, add a set); Wk4 3x5 @125kg (volume/intensity dip, hold pattern); " +
  "Wk5 4x4 @130kg reps quality focus; Wk6 deload 2x4 @105kg (~70%). " +
  "SQUAT (Lower A main, est1RM 92.4kg): Wk1 3x5 @72.5kg (~78%); Wk2 3x5 @75kg; Wk3 4x4 @77.5kg; " +
  "Wk4 3x5 @75kg; Wk5 4x4 @80kg (~87%); Wk6 deload 2x4 @62.5kg. " +
  "BENCH (Upper A main, est1RM 99kg, AC joint - stay moderate): Wk1 3x5 @77.5kg (~78%); Wk2 3x5 @80kg; " +
  "Wk3 4x4 @82.5kg; Wk4 3x5 @80kg; Wk5 4x4 @85kg (~86%); Wk6 deload 2x4 @67.5kg. " +
  "CHIN-UP (Upper B main, bodyweight-anchored toward 10 reps): Wk1 4 working sets x5-6 bodyweight; " +
  "Wk2 4x6; Wk3 4x7; Wk4 4x6 (quality/tempo); Wk5 4x8 bodyweight; Wk6 deload 3x5 bodyweight. " +
  "Accessories progress reps within the given range week to week. Weekly volume never rises >20% between weeks.";

describe("planSections", () => {
  it("finds one section per lift", () => {
    const headings = planSections(REAL).map((s) => s.heading);
    expect(headings).toEqual(["DEADLIFT", "SQUAT", "BENCH", "CHIN-UP"]);
  });

  it("ignores prose that isn't a lift heading", () => {
    // "Weekly volume never rises >20%" must not become a section.
    expect(planSections("Weekly volume never rises >20% between weeks.")).toEqual([]);
  });

  it("is empty for a plan with no per-lift headings", () => {
    expect(planSections("Wk1: technique. Wk2: add a set.")).toEqual([]);
  });
});

describe("weeklyPlanFor on the real plan", () => {
  it("reads the deadlift ladder", () => {
    const plan = weeklyPlanFor("Conventional Barbell Deadlift", REAL);
    expect(plan.map((w) => [w.week, w.load])).toEqual([
      [1, 122.5], [2, 127.5], [3, 130], [4, 125], [5, 130], [6, 105],
    ]);
  });

  it("matches an exercise whose name is longer than the heading", () => {
    expect(weeklyPlanFor("Barbell Bench Press", REAL).map((w) => w.load)).toEqual([
      77.5, 80, 82.5, 80, 85, 67.5,
    ]);
    expect(weeklyPlanFor("Back Squat", REAL).map((w) => w.load)).toEqual([
      72.5, 75, 77.5, 75, 80, 62.5,
    ]);
  });

  it("keeps the week note alongside the load", () => {
    const wk3 = weeklyPlanFor("Back Squat", REAL).find((w) => w.week === 3);
    expect(wk3?.note).toBe("4x4 @77.5kg");
  });

  it("returns weeks with no load for bodyweight work rather than nothing", () => {
    const plan = weeklyPlanFor("Chin-up", REAL);
    expect(plan.map((w) => w.week)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(plan.every((w) => w.load === null)).toBe(true);
    expect(plan[1].note).toBe("4x6");
  });

  it("does not attribute another lift's numbers to an exercise the plan omits", () => {
    // The single most important property: showing an athlete the wrong lift's
    // loads is worse than showing none.
    expect(weeklyPlanFor("Barbell Hip Thrust", REAL)).toEqual([]);
    expect(weeklyPlanFor("Lying Machine Leg Curl", REAL)).toEqual([]);
  });

  it("is not fooled by shared equipment words", () => {
    // "Barbell Hip Thrust" shares "barbell" with several headings and must
    // still find no match, because equipment is not identity.
    expect(weeklyPlanFor("Barbell Row", REAL)).toEqual([]);
  });

  it("is not fooled by a shared movement-pattern word", () => {
    // Hamish's actual Block 2 bug: "Bulgarian Split Squat" shares "squat" with
    // the "BACK SQUAT" heading and was shown that lift's numbers (up to
    // 82.5kg) even though the plan never names the split squat at all.
    // "Incline Dumbbell Press" and "Standing Dumbbell Overhead Press"
    // likewise shared bare "press" with "BENCH PRESS".
    const PRESS_AND_SQUAT =
      "BACK SQUAT (Lower A, best 82.5kg/est1RM 96.3kg): Wk1 3x5 @75kg; Wk2 deload 2x5 @62.5kg. " +
      "BENCH PRESS (Upper A, best 82.5kg/est1RM 96.3kg): Wk1 3x5 @77.5kg; Wk2 deload 2x5 @60kg.";
    expect(weeklyPlanFor("Bulgarian Split Squat", PRESS_AND_SQUAT)).toEqual([]);
    expect(weeklyPlanFor("Incline Dumbbell Press", PRESS_AND_SQUAT)).toEqual([]);
    expect(weeklyPlanFor("Standing Dumbbell Overhead Press", PRESS_AND_SQUAT)).toEqual([]);
    // The real lift itself must still match.
    expect(weeklyPlanFor("Back Squat", PRESS_AND_SQUAT).map((w) => w.load)).toEqual([75, 62.5]);
  });

  it("is not fooled by a shared lift-family word between deadlift variants", () => {
    // Same bug, different word: "CONVENTIONAL DEADLIFT" with "conventional"
    // filtered reduces to bare "deadlift", which "Romanian Deadlift" then
    // matched too — showing it the conventional deadlift's numbers.
    const DEADLIFT_VARIANT =
      "CONVENTIONAL DEADLIFT (Lower B, best 105kg/est1RM 122.5kg): Wk1 3x5 @95kg; Wk2 deload 2x5 @75kg.";
    expect(weeklyPlanFor("Romanian Deadlift", DEADLIFT_VARIANT)).toEqual([]);
    expect(weeklyPlanFor("Conventional Deadlift", DEADLIFT_VARIANT).map((w) => w.load)).toEqual([95, 75]);
  });

  it("is empty when there is no plan text", () => {
    expect(weeklyPlanFor("Back Squat", null)).toEqual([]);
    expect(weeklyPlanFor("Back Squat", "")).toEqual([]);
    expect(weeklyPlanFor("", REAL)).toEqual([]);
  });

  it("is empty when the exercise name is only generic words", () => {
    expect(weeklyPlanFor("Barbell Machine", REAL)).toEqual([]);
  });
});

describe("upcomingWeeks", () => {
  const plan = weeklyPlanFor("Back Squat", REAL);

  it("keeps the current week and everything after it", () => {
    // The current week is still ahead in the sense that matters: the athlete
    // has not finished it, so its target is still what they are working to.
    expect(upcomingWeeks(plan, 4).map((w) => w.week)).toEqual([4, 5, 6]);
  });

  it("returns the whole plan when the current week is unknown", () => {
    expect(upcomingWeeks(plan, null)).toHaveLength(6);
  });

  it("is empty once the block has run out", () => {
    expect(upcomingWeeks(plan, 9)).toEqual([]);
  });
});

describe("weeklyPlanFor keeps one lift's week out of the next lift's name", () => {
  // Every section's body runs to the next heading's own colon (see
  // planSections), so the raw slice for a lift's LAST week always includes
  // the next lift's full heading text — this is the shape that produces.
  const CHAINED =
    "BACK SQUAT (Lower A, best 82.5kg/est1RM 96.3kg): Wk1 3x5 @75kg; " +
    "Wk2 DELOAD 2x5 @62.5kg (~65% 1RM). " +
    "CONVENTIONAL DEADLIFT (Lower B, best 105kg/est1RM 122.5kg): Wk1 3x5 @95kg; Wk2 deload 2x5 @75kg.";

  it("does not carry the next lift's heading into the last week's note", () => {
    const squat = weeklyPlanFor("Back Squat", CHAINED);
    const wk2 = squat.find((w) => w.week === 2);
    expect(wk2?.note).toBe("DELOAD 2x5 @62.5kg (~65% 1RM)");
    expect(wk2?.note).not.toContain("CONVENTIONAL");
    expect(wk2?.note).not.toContain("DEADLIFT");
  });

  it("still reads the load correctly once the bleed is stripped", () => {
    const wk2 = weeklyPlanFor("Back Squat", CHAINED).find((w) => w.week === 2);
    expect(wk2?.load).toBe(62.5);
  });

  it("leaves the deadlift's own last week untouched — nothing follows it to bleed in", () => {
    const wk2 = weeklyPlanFor("Conventional Deadlift", CHAINED).find((w) => w.week === 2);
    expect(wk2?.note).toBe("deload 2x5 @75kg");
  });

  it("doesn't strip real week text that happens to start with a capital", () => {
    // A week clause beginning "Add a set" must survive — one capitalised word
    // followed by ordinary lowercase text is not a heading shape.
    const text = "ROW (Upper A): Wk1 3x8 @40kg; Wk2 Add a set at the same load.";
    const wk2 = weeklyPlanFor("Row", text).find((w) => w.week === 2);
    expect(wk2?.note).toBe("Add a set at the same load");
  });
});

describe("planSections finds a heading whose colon is followed by a lead-in aside", () => {
  // Hamish's actual Block 2 text: "rung = 5 reps @80kg." sits between the
  // heading's colon and its first week marker, with a real next heading
  // (CHIN-UP) still bounding the section — same shape as production, where
  // the trailing "Accessories" prose only ever follows the LAST lift.
  const ASIDE =
    "BACK SQUAT (Lower A, best 82.5kg/est1RM 96.3kg): Wk1 3x5 @75kg; Wk2 deload 2x5 @62.5kg. " +
    "BENCH PRESS (Upper A, best 82.5kg/est1RM 96.3kg): rung = 5 reps @80kg. Wk1 3x5 @77.5kg; " +
    "Wk2 deload 2x5 @60kg. " +
    "CHIN-UP (Upper B): Wk1 4x5 bodyweight; Wk2 deload 3x5 bodyweight. " +
    "Accessories: hold load, add 1 rep/week within the range through wk4, back off wk5-6.";

  it("still finds the section even with an aside before week 1", () => {
    const plan = weeklyPlanFor("Bench Press", ASIDE);
    expect(plan.map((w) => w.week)).toEqual([1, 2]);
    expect(plan.map((w) => w.load)).toEqual([77.5, 60]);
  });

  it("does not read the accessories aside's own week marker as a heading", () => {
    // "Accessories:" is followed eventually by "wk4" — that must not turn
    // "Accessories" into a section, since it isn't a lift name.
    const headings = planSections(ASIDE).map((s) => s.heading);
    expect(headings).not.toContain("Accessories");
  });
});

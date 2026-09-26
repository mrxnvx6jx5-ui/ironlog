import { describe, expect, it } from "vitest";
import {
  activeWeekFocus,
  classifyWeek,
  parseStoredWeekFocus,
  weeksForProgram,
  focusForDate,
  parseWeekFocus,
  progressionFromDescription,
  weekNumberFor,
} from "@/lib/programs/week-focus";

/**
 * The three real progression plans currently running in the database. Parsing
 * derived text is only worth doing if it works on what the coach actually
 * writes, so these are used verbatim rather than idealised.
 */
const REAL_BEGINNER =
  "Wk1: learn technique, 3 working sets, moderate load @RPE6-7 (leave 3-4 reps in reserve). " +
  "Wk2: same sets/reps, +2.5-5% load on main compounds where form is solid @RPE7. " +
  "Wk3: add 1 set to the main lift and one accessory (density/volume bump) @RPE7-8, conditioning +1 round or +30s cap. " +
  "Wk4 (deload): drop to 2 working sets and reduce load ~40%, keep mobility, RPE5-6 to recover.";

const REAL_HOME =
  "Wk1: Establish baseline technique, 2x10-12 on main lifts @RPE5-6, moderate accessory volume. " +
  "Wk2: Add 1 set to main lifts (3x10-12) and add a small load increase (~5%) where technique is solid. " +
  "Wk3: Peak week - increase load ~5-10% on main lifts, maintain 3x10-12. " +
  "Wk4: Deload - cut sets by ~40%, reduce load ~20-30%, keep movement patterns identical.";

/** Per-lift plan: each week is named more than once, under a different lift. */
const REAL_PER_LIFT =
  "DEADLIFT (anchor est1RM 148.5kg): Wk1 3x5 @122.5kg (~82%), Wk2 3x5 @127.5kg, " +
  "Wk3 4x4 @130kg (top load held, add a set), Wk4 3x5 @125kg. " +
  "BENCH: Wk1 3x5 @77.5kg, Wk2 3x5 @80kg, Wk3 4x4 @82.5kg, Wk4 deload 2x5 @65kg.";

describe("classifyWeek", () => {
  it("recognises a deload however it is spelled", () => {
    for (const s of ["deload week", "de-load", "back-off week", "recovery week", "unload"]) {
      expect(classifyWeek(s)).toBe("Deload");
    }
  });

  it("puts deload ahead of the load language in the same sentence", () => {
    // "Deload - reduce load ~20-30%" matches intensification patterns too.
    // Getting this one wrong has an actual training cost.
    expect(classifyWeek("Deload - cut sets by ~40%, reduce load ~20-30%")).toBe("Deload");
  });

  it("puts peak ahead of the load increase it describes", () => {
    expect(classifyWeek("Peak week - increase load ~5-10% on main lifts")).toBe("Peak");
  });

  it("reads technique work", () => {
    expect(classifyWeek("learn technique, moderate load")).toBe("Technique");
    expect(classifyWeek("Establish baseline technique")).toBe("Technique");
  });

  it("reads a load increase as intensification, including ranges", () => {
    expect(classifyWeek("+2.5-5% load on main compounds")).toBe("Intensification");
    expect(classifyWeek("a small load increase (~5%)")).toBe("Intensification");
    expect(classifyWeek("go heavier on the top set")).toBe("Intensification");
  });

  it("prefers the instruction over an incidental mention of technique", () => {
    // "where technique is solid" is a qualifier, not the point of the week.
    expect(classifyWeek("Add 1 set to main lifts where technique is solid")).toBe("Accumulation");
  });

  it("reads added sets as accumulation", () => {
    expect(classifyWeek("add 1 set to the main lift (density/volume bump)")).toBe("Accumulation");
  });

  it("falls back to a neutral label rather than nothing", () => {
    expect(classifyWeek("same as last week")).toBe("Progression");
  });
});

describe("parseWeekFocus on real plans", () => {
  it("reads the beginner block end to end", () => {
    const weeks = parseWeekFocus(REAL_BEGINNER);
    expect(weeks.map((w) => [w.week, w.label])).toEqual([
      [1, "Technique"], [2, "Intensification"], [3, "Accumulation"], [4, "Deload"],
    ]);
  });

  it("reads the home block, including its peak week", () => {
    expect(parseWeekFocus(REAL_HOME).map((w) => [w.week, w.label])).toEqual([
      [1, "Technique"], [2, "Accumulation"], [3, "Peak"], [4, "Deload"],
    ]);
  });

  it("merges a week named once per lift into a single entry", () => {
    const weeks = parseWeekFocus(REAL_PER_LIFT);
    expect(weeks.map((w) => w.week)).toEqual([1, 2, 3, 4]);
    // The deload is only mentioned under BENCH, but week 4 is still a deload.
    expect(weeks.find((w) => w.week === 4)?.label).toBe("Deload");
  });

  it("handles the spellings the coach mixes", () => {
    const weeks = parseWeekFocus("Week 1 - technique. Wk 2: add a set. wk3 deload.");
    expect(weeks.map((w) => [w.week, w.label])).toEqual([
      [1, "Technique"], [2, "Accumulation"], [3, "Deload"],
    ]);
  });

  it("returns nothing when no week is named, rather than labelling week one", () => {
    expect(parseWeekFocus("Progress load steadily throughout.")).toEqual([]);
    expect(parseWeekFocus("")).toEqual([]);
    expect(parseWeekFocus(null)).toEqual([]);
  });

  it("trims a long week description without cutting mid-word", () => {
    const long = `Wk1: ${"work ".repeat(60)}`;
    const detail = parseWeekFocus(long)[0].detail;
    expect(detail.length).toBeLessThanOrEqual(141);
    expect(detail.endsWith("…")).toBe(true);
  });
});

describe("weekNumberFor", () => {
  it("counts whole weeks from the block start", () => {
    expect(weekNumberFor("2026-08-13", "2026-08-13")).toBe(1);
    expect(weekNumberFor("2026-08-19", "2026-08-13")).toBe(1); // day 6, still week 1
    expect(weekNumberFor("2026-08-20", "2026-08-13")).toBe(2);
    expect(weekNumberFor("2026-09-03", "2026-08-13")).toBe(4);
  });

  it("is null before the block starts", () => {
    expect(weekNumberFor("2026-08-12", "2026-08-13")).toBeNull();
  });

  it("is null for an unparseable date rather than throwing", () => {
    expect(weekNumberFor("nonsense", "2026-08-13")).toBeNull();
  });
});

describe("focusForDate", () => {
  const weeks = parseWeekFocus(REAL_BEGINNER);

  it("gives the label for the week a date falls in", () => {
    expect(focusForDate("2026-09-03", "2026-08-13", weeks)).toMatchObject({
      week: 4, label: "Deload", totalWeeks: 4,
    });
  });

  it("is null past the end of the plan, rather than repeating the last week", () => {
    // Week 6 of a 4-week plan: the block has run over, and inventing a focus
    // would tell the athlete to deload again.
    expect(focusForDate("2026-09-17", "2026-08-13", weeks)).toBeNull();
  });

  it("is null when the plan couldn't be parsed", () => {
    expect(focusForDate("2026-08-13", "2026-08-13", [])).toBeNull();
  });
});

describe("progressionFromDescription", () => {
  it("pulls the plan out from under the Progression heading", () => {
    expect(progressionFromDescription("A four-day block.\n\nProgression:\nWk1: technique.")).toBe(
      "Wk1: technique.",
    );
  });

  it("falls back to the whole description when there is no heading", () => {
    expect(progressionFromDescription("Wk1: technique.")).toBe("Wk1: technique.");
  });

  it("handles an absent description", () => {
    expect(progressionFromDescription(null)).toBe("");
  });

  it("is not fooled by the word appearing in the description's own prose", () => {
    // The preamble routinely says things like "load progression is roughly
    // halved for this age band" well before the real heading — an unanchored
    // match locks onto that and returns everything from there on, which is
    // the whole rest of the description, not the plan.
    const description =
      "35-49 band: load progression is roughly halved versus a 20-something, " +
      "and deload frequency increases.\n\nProgression:\nSQUAT: Wk1 3x5 @75kg.";
    expect(progressionFromDescription(description)).toBe("SQUAT: Wk1 3x5 @75kg.");
  });

  it("requires the heading to start its own line, not just follow a colon", () => {
    // "...progression: adjust weekly" inline in a sentence is not the marker,
    // even though it has the word and a colon — there's no line break.
    const description = "Overload progression: adjust weekly based on RPE.";
    expect(progressionFromDescription(description)).toBe(description);
  });
});

describe("parseStoredWeekFocus — the generator's declared plan", () => {
  const declared = [
    { week: 1, focus: "Accumulation", detail: "Add a set to the main lift." },
    { week: 2, focus: "Deload", detail: "Drop volume 40%." },
  ];

  it("reads a well-formed declaration", () => {
    expect(parseStoredWeekFocus(declared)).toEqual([
      { week: 1, label: "Accumulation", detail: "Add a set to the main lift." },
      { week: 2, label: "Deload", detail: "Drop volume 40%." },
    ]);
  });

  it("drops entries that aren't valid, rather than trusting the column", () => {
    // JSONB holds whatever was written; this is read straight onto a calendar.
    const messy = [
      ...declared,
      { week: 0, focus: "Deload", detail: "" },
      { week: 3, focus: "Yolo", detail: "" },
      { week: "four", focus: "Peak", detail: "" },
      null,
      "not an object",
    ];
    expect(parseStoredWeekFocus(messy).map((w) => w.week)).toEqual([1, 2]);
  });

  it("keeps the first entry when a week is declared twice", () => {
    const dupes = [
      { week: 1, focus: "Peak", detail: "first" },
      { week: 1, focus: "Deload", detail: "second" },
    ];
    expect(parseStoredWeekFocus(dupes)).toEqual([{ week: 1, label: "Peak", detail: "first" }]);
  });

  it("is empty for anything that isn't an array", () => {
    for (const v of [null, undefined, {}, "[]", 7]) expect(parseStoredWeekFocus(v)).toEqual([]);
  });
});

describe("weeksForProgram", () => {
  const declared = [{ week: 1, focus: "Peak", detail: "Heaviest week." }];
  const prose = "Wk1: deload, drop volume.";

  it("prefers what the generator declared over what the prose implies", () => {
    // The two disagree on purpose: declared is the generator stating intent,
    // prose is us inferring it, so declared has to win.
    expect(weeksForProgram(declared, prose)).toEqual([
      { week: 1, label: "Peak", detail: "Heaviest week." },
    ]);
  });

  it("falls back to the prose for programs accepted before this existed", () => {
    expect(weeksForProgram(null, prose)).toEqual([
      { week: 1, label: "Deload", detail: "deload, drop volume." },
    ]);
  });

  it("falls back when the declaration is present but unusable", () => {
    expect(weeksForProgram([{ week: 1, focus: "Nonsense", detail: "" }], prose)[0].label).toBe("Deload");
  });

  it("is empty when there is neither", () => {
    expect(weeksForProgram(null, null)).toEqual([]);
  });
});

type FocusRow = { id: string; programName: string | null; week: number | null; focus: string | null };

describe("activeWeekFocus", () => {
  const row = (over: Partial<FocusRow> & { id: string }): FocusRow => ({
    programName: "Autumn Block", week: 3, focus: "Accumulation", ...over,
  });

  it("shows one week, not next week's as well", () => {
    // The bug: a Mon–Sun view holding the tail of week 3 and the start of
    // week 4 labelled both, putting "Deload" on screen a week early.
    const out = activeWeekFocus([
      row({ id: "a", week: 3, focus: "Accumulation" }),
      row({ id: "b", week: 3, focus: "Accumulation" }),
      row({ id: "c", week: 4, focus: "Deload" }),
    ]);
    expect(out).toHaveLength(1);
    expect(out[0].week).toBe(3);
    expect(out[0].focus).toBe("Accumulation");
  });

  it("follows the majority when the view has mostly moved on", () => {
    // One straggler on Monday must not relabel a period that is the new week.
    const out = activeWeekFocus([
      row({ id: "a", week: 3, focus: "Accumulation" }),
      row({ id: "b", week: 4, focus: "Deload" }),
      row({ id: "c", week: 4, focus: "Deload" }),
      row({ id: "d", week: 4, focus: "Deload" }),
    ]);
    expect(out).toHaveLength(1);
    expect(out[0].week).toBe(4);
  });

  it("breaks a tie toward the earlier week", () => {
    const out = activeWeekFocus([
      row({ id: "a", week: 4, focus: "Deload" }),
      row({ id: "b", week: 3, focus: "Accumulation" }),
    ]);
    expect(out[0].week).toBe(3);
  });

  it("still keeps two concurrent programs apart", () => {
    const out = activeWeekFocus([
      row({ id: "a", programName: "Autumn Block", week: 3, focus: "Accumulation" }),
      row({ id: "b", programName: "Autumn Block", week: 4, focus: "Deload" }),
      row({ id: "c", programName: "Conditioning", week: 1, focus: "Technique" }),
    ]);
    expect(out).toHaveLength(2);
    expect(out.map((r) => r.programName)).toEqual(["Autumn Block", "Conditioning"]);
    expect(out[0].week).toBe(3);
  });

  it("ignores rows with nothing to say", () => {
    expect(activeWeekFocus([
      row({ id: "a", focus: null }),
      row({ id: "b", week: null }),
    ])).toEqual([]);
    expect(activeWeekFocus([])).toEqual([]);
  });
});

import { describe, expect, it } from "vitest";
import { parseWorkoutSheet } from "@/lib/history/import/parse";
import { CONFIDENT_SCORE, matchAllNames, type LibraryEntry } from "@/lib/history/import/match";
import { groupIntoWorkouts, mappingKey, summarise, type NameMapping } from "@/lib/history/import/group";

/**
 * End-to-end across parse → match → group, on a sheet shaped like a real
 * hand-kept training log: shorthand names, a quoted comma, an extra column,
 * a blank spacer row, bodyweight sets, and one unreadable row.
 */

const LIBRARY: LibraryEntry[] = [
  { id: "lib-squat", name: "Back Squat" },
  { id: "lib-bench", name: "Barbell Bench Press" },
  { id: "lib-rdl", name: "Romanian Deadlift" },
  { id: "lib-pullup", name: "Pull Up" },
  { id: "lib-curl", name: "Dumbbell Bicep Curl" },
];

const SHEET = [
  "Date,Exercise,Reps,Weight (kg),Notes",
  "12/03/2026,Back Squat,5,100,felt good",
  "12/03/2026,Back Squat,5,105,",
  "12/03/2026,BB Bench,8,80,",
  "",
  '14/03/2026,"Squats, paused",3,90,tempo',
  "14/03/2026,Pull Ups,10,BW,",
  "14/03/2026,RDL,8,70,",
  "14/03/2026,Sled Push,20,60,not in library",
  "not a date,Back Squat,5,100,typo row",
].join("\n");

/** Build the mapping the preview screen would pre-select. */
function autoMapping(sheet: string) {
  const parsed = parseWorkoutSheet(sheet, { dateOrder: "dmy" });
  const matches = matchAllNames(parsed.sets.map((s) => s.exerciseName), LIBRARY);
  const mapping: NameMapping = {};
  for (const m of matches) {
    const best = m.candidates[0];
    mapping[mappingKey(m.sourceName)] = best && best.score >= CONFIDENT_SCORE ? best.id : null;
  }
  return { parsed, matches, mapping };
}

describe("import pipeline", () => {
  it("reads a messy real-world sheet end to end", () => {
    const { parsed, matches, mapping } = autoMapping(SHEET);

    // The malformed row is reported, not silently dropped; everything else parses.
    expect(parsed.sets).toHaveLength(7);
    expect(parsed.issues).toHaveLength(1);
    expect(parsed.issues[0].reason).toMatch(/date/i);

    // Day-first is proven by "14" in the first position — no guessing needed.
    expect(parsed.dateOrder).toBe("dmy");
    expect(parsed.dateOrderAmbiguous).toBe(false);

    // Shorthand and plurals resolve to the library without user intervention.
    expect(mapping[mappingKey("BB Bench")]).toBe("lib-bench");
    expect(mapping[mappingKey("RDL")]).toBe("lib-rdl");
    expect(mapping[mappingKey("Pull Ups")]).toBe("lib-pullup");

    // A name with no library equivalent is left unmapped for the athlete to decide.
    const sled = matches.find((m) => m.sourceName === "Sled Push");
    expect(sled?.candidates).toEqual([]);
    expect(mapping[mappingKey("Sled Push")]).toBeNull();

    // A genuinely ambiguous variant is offered as a suggestion but NOT
    // auto-selected — the athlete confirms it on the preview screen.
    const paused = matches.find((m) => m.sourceName === "Squats, paused");
    expect(paused?.candidates[0]?.id).toBe("lib-squat");
    expect(paused!.candidates[0].score).toBeLessThan(CONFIDENT_SCORE);
    expect(mapping[mappingKey("Squats, paused")]).toBeNull();

    // Resolve it the way the UI would, then commit.
    const confirmed = { ...mapping, [mappingKey("Squats, paused")]: "lib-squat" };
    const { workouts, skippedSets, skippedNames } = groupIntoWorkouts(parsed.sets, confirmed, "kg");

    // Two training days, oldest first.
    expect(workouts.map((w) => w.date)).toEqual(["2026-03-12", "2026-03-14"]);

    // Repeated squat sets collapse into one exercise carrying both sets.
    const squat = workouts[0].exercises.find((e) => e.libraryExerciseId === "lib-squat");
    expect(squat?.sets).toEqual([
      { reps: 5, load: 100 },
      { reps: 5, load: 105 },
    ]);

    // "BW" is a real set at zero load, not a parse failure.
    const pullups = workouts[1].exercises.find((e) => e.libraryExerciseId === "lib-pullup");
    expect(pullups?.sets).toEqual([{ reps: 10, load: 0 }]);

    // The unmatched exercise is excluded and accounted for.
    expect(skippedSets).toBe(1);
    expect(skippedNames).toEqual(["Sled Push"]);

    expect(summarise(workouts)).toMatchObject({ workouts: 2, sets: 6 });
  });

  it("keeps a quoted field containing a comma as one exercise name", () => {
    const { parsed } = autoMapping(SHEET);
    expect(parsed.sets.some((s) => s.exerciseName === "Squats, paused")).toBe(true);
  });

  it("re-reading with the opposite date order moves the workouts, nothing else", () => {
    // 12/03 and 14/03 — reading month-first makes 14 an invalid month.
    const mdy = parseWorkoutSheet(SHEET, { dateOrder: "mdy" });
    // The detector still proves day-first from "14", so the preference is overridden.
    expect(mdy.dateOrder).toBe("dmy");
    expect(mdy.sets).toHaveLength(7);
  });

  it("converts a pounds sheet to kg on the way into workouts", () => {
    const lbSheet = [
      "Date,Exercise,Reps,Weight",
      "2026-03-12,Back Squat,5,225",
    ].join("\n");
    const parsed = parseWorkoutSheet(lbSheet);
    const { workouts } = groupIntoWorkouts(parsed.sets, { "back squat": "lib-squat" }, "lb");
    expect(workouts[0].exercises[0].sets[0].load).toBeCloseTo(102.1, 5);
  });

  it("produces an empty import rather than throwing when everything is skipped", () => {
    const { parsed } = autoMapping(SHEET);
    const nothingMapped: NameMapping = {};
    const result = groupIntoWorkouts(parsed.sets, nothingMapped, "kg");
    expect(result.workouts).toEqual([]);
    expect(result.skippedSets).toBe(7);
    expect(summarise(result.workouts).sets).toBe(0);
  });
});

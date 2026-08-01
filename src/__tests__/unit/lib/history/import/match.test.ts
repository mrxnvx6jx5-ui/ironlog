import { describe, expect, it } from "vitest";
import {
  CONFIDENT_SCORE,
  SUGGESTION_FLOOR,
  diceCoefficient,
  matchAllNames,
  matchExerciseName,
  normaliseExerciseName,
  similarity,
  singularise,
  type LibraryEntry,
} from "@/lib/history/import/match";

const LIBRARY: LibraryEntry[] = [
  { id: "lib-bench", name: "Barbell Bench Press" },
  { id: "lib-squat", name: "Back Squat" },
  { id: "lib-crossover", name: "Cable Crossover" },
  { id: "lib-rdl", name: "Romanian Deadlift" },
  { id: "lib-ohp", name: "Overhead Press" },
  { id: "lib-curl", name: "Dumbbell Bicep Curl" },
];

describe("normaliseExerciseName", () => {
  it("lowercases and strips punctuation", () => {
    expect(normaliseExerciseName("  Back-Squat!  ")).toBe("back squat");
  });

  it("expands gym shorthand on whole tokens only", () => {
    expect(normaliseExerciseName("BB Bench")).toBe("barbell bench");
    expect(normaliseExerciseName("DB Curl")).toBe("dumbbell curl");
    expect(normaliseExerciseName("RDL")).toBe("romanian deadlift");
    // Already-expanded words are left alone.
    expect(normaliseExerciseName("Barbell Bench")).toBe("barbell bench");
  });

  it("normalises common plurals so 'Squats' matches 'Squat'", () => {
    expect(normaliseExerciseName("Squats")).toBe("squat");
    expect(normaliseExerciseName("Lateral Raises")).toBe("lateral raise");
    expect(normaliseExerciseName("Pull Ups")).toBe("pull up");
    expect(normaliseExerciseName("Bench Presses")).toBe("bench press");
  });

  it("does not expand 'lat', which would conflate pulldowns with lateral raises", () => {
    expect(normaliseExerciseName("Lat Pulldown")).toBe("lat pulldown");
  });

  it("returns an empty string for input with no letters", () => {
    expect(normaliseExerciseName("---")).toBe("");
  });
});

describe("singularise", () => {
  it("strips a regular trailing s, down to three-letter tokens", () => {
    expect(singularise("squats")).toBe("squat");
    expect(singularise("ups")).toBe("up");
    expect(singularise("dips")).toBe("dip");
  });

  it("protects 'ss' endings and very short tokens", () => {
    expect(singularise("press")).toBe("press");
    expect(singularise("cross")).toBe("cross");
    expect(singularise("is")).toBe("is");
  });

  it("leaves non-plural tokens alone", () => {
    expect(singularise("bench")).toBe("bench");
  });
});

describe("diceCoefficient", () => {
  it("is 1 for identical strings and 0 for disjoint ones", () => {
    expect(diceCoefficient("bench", "bench")).toBe(1);
    expect(diceCoefficient("abcd", "wxyz")).toBe(0);
  });

  it("returns 0 when either string is too short to have bigrams", () => {
    expect(diceCoefficient("a", "abc")).toBe(0);
  });

  it("scores partial overlap between 0 and 1", () => {
    const score = diceCoefficient("bench press", "bench pres");
    expect(score).toBeGreaterThan(0.8);
    expect(score).toBeLessThan(1);
  });
});

describe("similarity", () => {
  it("is 1 for an exact normalised match", () => {
    expect(similarity("back squat", "back squat")).toBe(1);
  });

  it("is 0 when either side is empty", () => {
    expect(similarity("", "back squat")).toBe(0);
    expect(similarity("back squat", "")).toBe(0);
  });

  it("rates a contained abbreviation above an unrelated name", () => {
    const contained = similarity("barbell bench", "barbell bench press");
    const unrelated = similarity("barbell bench", "romanian deadlift");
    expect(contained).toBeGreaterThan(unrelated);
    expect(contained).toBeGreaterThan(CONFIDENT_SCORE);
  });
});

describe("matchExerciseName", () => {
  it("matches an exact library name with a perfect score", () => {
    const [top] = matchExerciseName("Back Squat", LIBRARY);
    expect(top.id).toBe("lib-squat");
    expect(top.score).toBe(1);
  });

  it("resolves gym shorthand to the full library entry", () => {
    expect(matchExerciseName("BB Bench", LIBRARY)[0].id).toBe("lib-bench");
    expect(matchExerciseName("RDL", LIBRARY)[0].id).toBe("lib-rdl");
    expect(matchExerciseName("OHP", LIBRARY)[0].id).toBe("lib-ohp");
  });

  it("is case- and punctuation-insensitive", () => {
    expect(matchExerciseName("back-squat", LIBRARY)[0].id).toBe("lib-squat");
  });

  it("returns nothing for a name with no plausible match", () => {
    expect(matchExerciseName("Sled Push", LIBRARY)).toEqual([]);
    expect(matchExerciseName("!!!", LIBRARY)).toEqual([]);
  });

  it("orders candidates by score and respects the limit", () => {
    const results = matchExerciseName("Cable Fly", LIBRARY, 2);
    expect(results.length).toBeLessThanOrEqual(2);
    for (let i = 1; i < results.length; i++) {
      expect(results[i - 1].score).toBeGreaterThanOrEqual(results[i].score);
    }
    expect(results.every((r) => r.score >= SUGGESTION_FLOOR)).toBe(true);
  });
});

describe("matchAllNames", () => {
  it("deduplicates case-insensitively and preserves first-seen order", () => {
    const matches = matchAllNames(
      ["Back Squat", "BB Bench", "back squat", "  BACK SQUAT  "],
      LIBRARY,
    );
    expect(matches.map((m) => m.sourceName)).toEqual(["Back Squat", "BB Bench"]);
  });

  it("ignores blank names", () => {
    expect(matchAllNames(["", "   ", "Back Squat"], LIBRARY)).toHaveLength(1);
  });

  it("returns an empty candidate list for unmatched names rather than dropping them", () => {
    const matches = matchAllNames(["Sled Push"], LIBRARY);
    expect(matches).toHaveLength(1);
    expect(matches[0].candidates).toEqual([]);
  });
});

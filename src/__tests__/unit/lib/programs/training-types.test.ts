import { describe, expect, it } from "vitest";
import {
  TRAINING_TYPES,
  TRAINING_TYPE_IDS,
  MIN_QUALIFYING_EXERCISES,
  exerciseQualifiesForType,
  qualifyingTypesFor,
  trainingTypeLabel,
  trainingTypeIdSchema,
  type QualifyingExercise,
} from "@/lib/programs/training-types";

describe("TRAINING_TYPES", () => {
  it("has exactly the seven documented types, each with a label", () => {
    // Copy before sorting — TRAINING_TYPE_IDS is the real exported (and
    // order-significant, per qualifyingTypesFor) array, not a fixture.
    expect([...TRAINING_TYPE_IDS].sort()).toEqual(
      ["weights", "hiit", "cardio", "yoga", "pilates", "mobility", "plyometrics"].sort(),
    );
    for (const t of TRAINING_TYPES) expect(t.label.length).toBeGreaterThan(0);
  });
});

describe("MIN_QUALIFYING_EXERCISES", () => {
  it("is the documented starting threshold of 8", () => {
    expect(MIN_QUALIFYING_EXERCISES).toBe(8);
  });
});

describe("exerciseQualifiesForType — weights", () => {
  it("qualifies resistance and olympic categories", () => {
    expect(exerciseQualifiesForType({ category: "resistance" }, "weights")).toBe(true);
    expect(exerciseQualifiesForType({ category: "olympic" }, "weights")).toBe(true);
  });

  it("does not qualify other categories", () => {
    expect(exerciseQualifiesForType({ category: "cardio" }, "weights")).toBe(false);
    expect(exerciseQualifiesForType({ category: "mobility" }, "weights")).toBe(false);
  });
});

describe("exerciseQualifiesForType — hiit", () => {
  it("qualifies cardio, conditioning and plyometric categories", () => {
    expect(exerciseQualifiesForType({ category: "cardio" }, "hiit")).toBe(true);
    expect(exerciseQualifiesForType({ category: "conditioning" }, "hiit")).toBe(true);
    expect(exerciseQualifiesForType({ category: "plyometric" }, "hiit")).toBe(true);
  });

  it("qualifies a bodyweight exercise regardless of category", () => {
    expect(exerciseQualifiesForType({ category: "resistance", equipment: "bodyweight" }, "hiit")).toBe(true);
  });

  it("does not qualify a loaded resistance exercise", () => {
    expect(exerciseQualifiesForType({ category: "resistance", equipment: "barbell" }, "hiit")).toBe(false);
  });
});

describe("exerciseQualifiesForType — cardio, mobility, plyometrics", () => {
  it("each qualifies only its own category", () => {
    expect(exerciseQualifiesForType({ category: "cardio" }, "cardio")).toBe(true);
    expect(exerciseQualifiesForType({ category: "mobility" }, "cardio")).toBe(false);

    expect(exerciseQualifiesForType({ category: "mobility" }, "mobility")).toBe(true);
    expect(exerciseQualifiesForType({ category: "resistance" }, "mobility")).toBe(false);

    expect(exerciseQualifiesForType({ category: "plyometric" }, "plyometrics")).toBe(true);
    expect(exerciseQualifiesForType({ category: "cardio" }, "plyometrics")).toBe(false);
  });
});

describe("exerciseQualifiesForType — yoga and pilates", () => {
  it("qualifies by discipline tag, independent of category", () => {
    const tagged: QualifyingExercise = { category: "mobility", disciplines: ["yoga"] };
    expect(exerciseQualifiesForType(tagged, "yoga")).toBe(true);
    expect(exerciseQualifiesForType(tagged, "pilates")).toBe(false);
  });

  it("an exercise can carry both tags", () => {
    const both: QualifyingExercise = { category: "resistance", disciplines: ["yoga", "pilates"] };
    expect(exerciseQualifiesForType(both, "yoga")).toBe(true);
    expect(exerciseQualifiesForType(both, "pilates")).toBe(true);
  });

  it("handles a missing or empty disciplines array without throwing", () => {
    expect(exerciseQualifiesForType({ category: "mobility" }, "yoga")).toBe(false);
    expect(exerciseQualifiesForType({ category: "mobility", disciplines: [] }, "pilates")).toBe(false);
    expect(exerciseQualifiesForType({ category: "mobility", disciplines: null }, "yoga")).toBe(false);
  });
});

describe("qualifyingTypesFor", () => {
  it("returns every type an exercise qualifies for, in TRAINING_TYPES order", () => {
    // A bodyweight resistance exercise is both Weights and HIIT.
    expect(qualifyingTypesFor({ category: "resistance", equipment: "bodyweight" })).toEqual(["weights", "hiit"]);
  });

  it("returns an empty array for an exercise matching nothing", () => {
    expect(qualifyingTypesFor({ category: "unknown-category" })).toEqual([]);
  });

  it("includes yoga and pilates alongside category-derived types", () => {
    expect(qualifyingTypesFor({ category: "resistance", disciplines: ["pilates"] })).toEqual(["weights", "pilates"]);
  });
});

describe("trainingTypeLabel", () => {
  it("returns the documented label for each id", () => {
    expect(trainingTypeLabel("hiit")).toBe("HIIT");
    expect(trainingTypeLabel("plyometrics")).toBe("Plyometrics");
  });
});

describe("trainingTypeIdSchema", () => {
  it("accepts every documented id", () => {
    for (const id of TRAINING_TYPE_IDS) expect(trainingTypeIdSchema.safeParse(id).success).toBe(true);
  });

  it("rejects anything else", () => {
    expect(trainingTypeIdSchema.safeParse("yodel").success).toBe(false);
    expect(trainingTypeIdSchema.safeParse("").success).toBe(false);
  });
});

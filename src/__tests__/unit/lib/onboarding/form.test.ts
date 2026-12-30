import { describe, expect, it } from "vitest";
import {
  EMPTY_FORM,
  fromStored,
  hasRequired,
  toPayload,
  toggleIn,
  type PreferencesForm,
} from "@/lib/onboarding/form";

function filled(over: Partial<PreferencesForm> = {}): PreferencesForm {
  return {
    ...EMPTY_FORM,
    primaryGoal: "strength",
    experienceLevel: "intermediate",
    equipment: "full_gym",
    ...over,
  };
}

describe("fromStored", () => {
  it("returns defaults for a missing row", () => {
    expect(fromStored(null)).toEqual(EMPTY_FORM);
    expect(fromStored(undefined)).toEqual(EMPTY_FORM);
  });

  it("hydrates text, list and numeric fields", () => {
    const form = fromStored({
      primaryGoal: "hypertrophy",
      daysPerWeek: 5,
      sessionLengthMin: 45,
      focusMuscleGroups: ["chest", "back"],
      ageYears: 41,
      bodyweightKg: 82.5,
    });
    expect(form.primaryGoal).toBe("hypertrophy");
    expect(form.daysPerWeek).toBe(5);
    expect(form.sessionLengthMin).toBe(45);
    expect(form.focusMuscleGroups).toEqual(["chest", "back"]);
    // Numerics are edited as text, so they arrive stringified.
    expect(form.ageYears).toBe("41");
    expect(form.bodyweightKg).toBe("82.5");
  });

  it("keeps defaults for fields the row omits or types wrongly", () => {
    const form = fromStored({ primaryGoal: 42, focusMuscleGroups: "chest", daysPerWeek: "5" });
    expect(form.primaryGoal).toBe("");
    expect(form.focusMuscleGroups).toEqual([]);
    expect(form.daysPerWeek).toBe(3);
  });

  it("drops non-string members of a list", () => {
    expect(fromStored({ trainingQualities: ["power", 7, null] }).trainingQualities).toEqual(["power"]);
  });

  it("hydrates saved training types, and defaults to none for an athlete who never chose any", () => {
    expect(fromStored({ trainingTypes: ["weights", "yoga"] }).trainingTypes).toEqual(["weights", "yoga"]);
    expect(fromStored({ primaryGoal: "strength" }).trainingTypes).toEqual([]);
  });

  it("treats a zero age as present, not missing", () => {
    expect(fromStored({ ageYears: 0 }).ageYears).toBe("0");
  });
});

describe("toPayload", () => {
  it("trims optional text and stores absence as null", () => {
    const p = toPayload(filled({ improvementFocus: "  touch my toes  ", injuries: "   " }));
    expect(p.improvementFocus).toBe("touch my toes");
    expect(p.injuries).toBeNull();
  });

  it("converts numeric text, and empty text to null", () => {
    expect(toPayload(filled({ ageYears: "41", bodyweightKg: "82.5" }))).toMatchObject({
      ageYears: 41,
      bodyweightKg: 82.5,
    });
    expect(toPayload(filled())).toMatchObject({ ageYears: null, bodyweightKg: null });
  });

  it("drops home equipment unless they actually train at home", () => {
    const gym = toPayload(filled({ equipment: "full_gym", homeEquipment: ["barbell"] }));
    expect(gym.homeEquipment).toEqual([]);
    const home = toPayload(filled({ equipment: "home", homeEquipment: ["barbell"] }));
    expect(home.homeEquipment).toEqual(["barbell"]);
  });

  it("passes required fields through unchanged", () => {
    expect(toPayload(filled({ daysPerWeek: 4, sessionLengthMin: 75 }))).toMatchObject({
      primaryGoal: "strength",
      experienceLevel: "intermediate",
      equipment: "full_gym",
      daysPerWeek: 4,
      sessionLengthMin: 75,
    });
  });

  it("nulls empty single-select fields", () => {
    expect(toPayload(filled())).toMatchObject({ sex: null, repRangeStyle: null });
    expect(toPayload(filled({ sex: "female", repRangeStyle: "moderate" }))).toMatchObject({
      sex: "female",
      repRangeStyle: "moderate",
    });
  });

  it("saves with no training types chosen — an existing athlete must still be able to save", () => {
    expect(toPayload(filled({ trainingTypes: [] }))).toMatchObject({ trainingTypes: [] });
  });

  it("passes chosen training types through unchanged", () => {
    expect(toPayload(filled({ trainingTypes: ["weights", "yoga"] }))).toMatchObject({
      trainingTypes: ["weights", "yoga"],
    });
  });
});

describe("toggleIn", () => {
  it("adds a missing value and removes a present one", () => {
    expect(toggleIn(["a"], "b")).toEqual(["a", "b"]);
    expect(toggleIn(["a", "b"], "a")).toEqual(["b"]);
  });

  it("does not mutate the input", () => {
    const list = ["a"];
    toggleIn(list, "b");
    expect(list).toEqual(["a"]);
  });
});

describe("hasRequired", () => {
  it("needs goal, experience and equipment", () => {
    expect(hasRequired(filled())).toBe(true);
    expect(hasRequired(filled({ primaryGoal: "" }))).toBe(false);
    expect(hasRequired(filled({ experienceLevel: "" }))).toBe(false);
    expect(hasRequired(filled({ equipment: "" }))).toBe(false);
  });

  it("rejects out-of-range schedule values", () => {
    expect(hasRequired(filled({ daysPerWeek: 0 }))).toBe(false);
    expect(hasRequired(filled({ sessionLengthMin: 10 }))).toBe(false);
  });
});

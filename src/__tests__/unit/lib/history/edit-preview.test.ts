import { describe, expect, it } from "vitest";
import { explainFlag, heaviestAfter, describeCorrection, weightFieldLabel } from "@/lib/history/edit-preview";

describe("explainFlag", () => {
  it("converts a rep-based baseline (an estimated 1RM) back to a weight before comparing", () => {
    // baseline = epley1RM(100, 5) — the usual 100 kg this set's baseline
    // actually represents. Dividing load by the raw baseline would give a
    // misleading ratio; converting back to a weight recovers the real 10x.
    expect(explainFlag(1000, 116.7, 5, "reps")).toBe("1000 kg is about 10 times your usual weight for this exercise.");
  });

  it("compares a timed/distance baseline directly — it's already a weight", () => {
    expect(explainFlag(1000, 100, 1, "timed")).toBe("1000 kg is about 10 times your usual weight for this exercise.");
  });

  it("uses 'time' (singular) when the rounded multiple is 1", () => {
    // Rounds to 1x but still clears the "worth naming" ratio threshold on the
    // low side's reciprocal check — exercise the singular branch directly.
    expect(explainFlag(140, 100, 1, "timed")).toContain("1 time ");
  });

  it("names a common fraction word on the low side", () => {
    expect(explainFlag(10, 100, 1, "timed")).toBe("10 kg is about a tenth of your usual weight for this exercise.");
    expect(explainFlag(50, 100, 1, "timed")).toBe("50 kg is about half of your usual weight for this exercise.");
  });

  it("falls back to 1/N for a fraction with no word", () => {
    expect(explainFlag(14.3, 100, 1, "timed")).toBe("14.3 kg is about 1/7 of your usual weight for this exercise.");
  });

  it("falls back to plain wording when the ratio is too close to name", () => {
    expect(explainFlag(120, 100, 1, "timed")).toBe("120 kg doesn't match your usual weight for this exercise (usually about 100 kg).");
  });

  it("handles a zero/negative baseline without dividing by it", () => {
    expect(explainFlag(100, 0, 1, "timed")).toBe("100 kg doesn't match your history for this exercise.");
  });
});

describe("heaviestAfter", () => {
  const sets = [
    { id: "a", load: 100 },
    { id: "b", load: 1000 },
    { id: "c", load: 80 },
  ];

  it("substitutes the new load for every targeted id before taking the max", () => {
    expect(heaviestAfter(sets, new Set(["b"]), 100)).toBe(100);
  });

  it("leaves the max unchanged when the corrected set wasn't the heaviest", () => {
    expect(heaviestAfter(sets, new Set(["c"]), 85)).toBe(1000);
  });

  it("ignores a set with no id", () => {
    expect(heaviestAfter([{ load: 500 }], new Set(["x"]), 1)).toBe(500);
  });
});

describe("weightFieldLabel", () => {
  it("labels dumbbell and kettlebell work as per hand", () => {
    expect(weightFieldLabel("Dumbbell Bench Press")).toBe("Weight (per hand)");
    expect(weightFieldLabel("Kettlebell Swing")).toBe("Weight (per hand)");
    expect(weightFieldLabel("DB Row")).toBe("Weight (per hand)");
  });

  it("uses the plain label for everything else", () => {
    expect(weightFieldLabel("Barbell Back Squat")).toBe("Weight");
    expect(weightFieldLabel("Leg Press")).toBe("Weight");
  });
});

describe("describeCorrection", () => {
  it("includes the heaviest clause when the correction moves it", () => {
    expect(describeCorrection(1000, 100, 1000, 120)).toBe("1000 kg to 100 kg. Heaviest: 1000 kg to 120 kg.");
  });

  it("omits the heaviest clause when it doesn't move", () => {
    expect(describeCorrection(50, 55, 120, 120)).toBe("50 kg to 55 kg.");
  });
});

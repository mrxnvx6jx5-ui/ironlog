import { describe, expect, it } from "vitest";
import { estimateEnergyKJ, estimateDistanceKm } from "@/lib/energy";

/**
 * The session-summary figures. These are estimates, but they're the numbers an
 * athlete sees after every workout, and the module described itself as
 * "pure + unit-testable" while having no tests at all.
 */

describe("estimateEnergyKJ", () => {
  const base = { sex: "male", bodyweightKg: 80, durationSeconds: 3600 };

  it("applies the MET formula: MET x 3.5 x kg / 200 x minutes, in kJ", () => {
    // 5 × 3.5 × 80 / 200 × 60 = 420 kcal → × 1.0 → × 4.184 = 1757.28 → 1757
    expect(estimateEnergyKJ(base)).toBe(1757);
  });

  it("scales linearly with duration", () => {
    // Half the time is half the work: 210 kcal × 4.184 = 878.64 → 879
    expect(estimateEnergyKJ({ ...base, durationSeconds: 1800 })).toBe(879);
  });

  it("scales linearly with bodyweight", () => {
    // Half the mass moved is half the cost — same 879 as half the duration.
    expect(estimateEnergyKJ({ ...base, bodyweightKg: 40 })).toBe(879);
  });

  it("uses a higher MET for cardio than resistance work", () => {
    expect(estimateEnergyKJ({ ...base, met: 8 })).toBeGreaterThan(estimateEnergyKJ(base));
  });

  it("adjusts for sex, with unknown sitting between the two", () => {
    const male = estimateEnergyKJ({ ...base, sex: "male" });
    const female = estimateEnergyKJ({ ...base, sex: "female" });
    const unknown = estimateEnergyKJ({ ...base, sex: null });

    expect(female).toBeLessThan(male);
    expect(unknown).toBeGreaterThan(female);
    expect(unknown).toBeLessThan(male);
  });

  it("treats 'other' as unknown rather than defaulting to male", () => {
    expect(estimateEnergyKJ({ ...base, sex: "other" })).toBe(
      estimateEnergyKJ({ ...base, sex: null }),
    );
  });

  it("assumes 75kg when bodyweight is missing or nonsensical", () => {
    const assumed = estimateEnergyKJ({ ...base, bodyweightKg: 75 });
    expect(estimateEnergyKJ({ ...base, bodyweightKg: null })).toBe(assumed);
    expect(estimateEnergyKJ({ ...base, bodyweightKg: undefined })).toBe(assumed);
    expect(estimateEnergyKJ({ ...base, bodyweightKg: 0 })).toBe(assumed);
    expect(estimateEnergyKJ({ ...base, bodyweightKg: -10 })).toBe(assumed);
  });

  it("never returns a negative figure for a nonsensical duration", () => {
    expect(estimateEnergyKJ({ ...base, durationSeconds: 0 })).toBe(0);
    expect(estimateEnergyKJ({ ...base, durationSeconds: -600 })).toBe(0);
  });
});

describe("estimateDistanceKm", () => {
  it("estimates from the recognised activity's pace over the duration", () => {
    // Running ≈ 9 km/h for 30 minutes → 4.5 km
    expect(estimateDistanceKm(["Treadmill Run"], 1800)).toBe(4.5);
  });

  it("averages the pace across several recognised activities", () => {
    // run 9 + cycle 22 → mean 15.5 km/h for one hour
    expect(estimateDistanceKm(["Outdoor Run", "Assault Bike"], 3600)).toBe(15.5);
  });

  it("matches activities case-insensitively and by keyword", () => {
    expect(estimateDistanceKm(["ROWING MACHINE"], 3600)).toBe(12);
    expect(estimateDistanceKm(["Ski Erg Intervals"], 3600)).toBe(12);
  });

  it("returns 0 when nothing is a recognised distance activity", () => {
    expect(estimateDistanceKm(["Back Squat", "Bench Press"], 3600)).toBe(0);
    expect(estimateDistanceKm([], 3600)).toBe(0);
  });

  it("ignores unrecognised names rather than dragging the average to zero", () => {
    // Only the run counts; the squat contributes nothing.
    expect(estimateDistanceKm(["Outdoor Run", "Back Squat"], 3600)).toBe(9);
  });

  it("never returns a negative distance", () => {
    expect(estimateDistanceKm(["Outdoor Run"], -3600)).toBe(0);
  });

  it("rounds to one decimal place", () => {
    const km = estimateDistanceKm(["Swim"], 1000);
    expect(km).toBe(Math.round(km * 10) / 10);
  });
});

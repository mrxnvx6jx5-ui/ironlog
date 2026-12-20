import { describe, expect, it } from "vitest";
import { formatDistance, isDistance, isDistanceText, parseDistance } from "@/lib/workout/distance";

describe("parseDistance", () => {
  it("reads metres however they're written", () => {
    expect(parseDistance("20m")).toBe(20);
    expect(parseDistance("20 m")).toBe(20);
    expect(parseDistance("400 metres")).toBe(400);
    expect(parseDistance("400 meters")).toBe(400);
    expect(parseDistance("  100M  ")).toBe(100);
  });

  it("reads kilometres, converted to metres", () => {
    expect(parseDistance("1km")).toBe(1000);
    expect(parseDistance("1.5 km")).toBe(1500);
    expect(parseDistance("0.4km")).toBe(400);
    expect(parseDistance("2 kilometres")).toBe(2000);
  });

  it("reads a range, lead value wins", () => {
    expect(parseDistance("20-30m")).toBe(20);
    expect(parseDistance("1-2km")).toBe(1000);
  });

  it("leaves a bare number as reps, not a distance", () => {
    expect(parseDistance("30")).toBeNull();
    expect(parseDistance("8")).toBeNull();
    expect(parseDistance("8-10")).toBeNull();
  });

  it("carries the each-side qualifier without eating it", () => {
    expect(parseDistance("20m each side")).toBe(20);
    expect(parseDistance("20m/side")).toBe(20);
  });

  it("doesn't mistake an unrelated unit for distance", () => {
    expect(parseDistance("5 rounds")).toBeNull();
    expect(parseDistance("3 sets")).toBeNull();
    expect(parseDistance("AMRAP")).toBeNull();
    expect(parseDistance("")).toBeNull();
    expect(parseDistance(null)).toBeNull();
    expect(parseDistance(undefined)).toBeNull();
  });

  it("does not read a duration string as a distance", () => {
    expect(parseDistance("30s")).toBeNull();
    expect(parseDistance("1 min")).toBeNull();
    expect(parseDistance("1:30")).toBeNull();
  });
});

describe("isDistanceText", () => {
  it("matches what parseDistance matches", () => {
    expect(isDistanceText("20m")).toBe(true);
    expect(isDistanceText("8-10")).toBe(false);
  });
});

describe("isDistance", () => {
  it("is true only for a positive distanceMeters", () => {
    expect(isDistance({ distanceMeters: 20 })).toBe(true);
    expect(isDistance({ distanceMeters: 0 })).toBe(false);
    expect(isDistance({ distanceMeters: null })).toBe(false);
    expect(isDistance({})).toBe(false);
  });
});

describe("formatDistance", () => {
  it("shows metres under a kilometre", () => {
    expect(formatDistance(20)).toBe("20m");
    expect(formatDistance(400)).toBe("400m");
    expect(formatDistance(20.5)).toBe("20.5m");
  });

  it("shows kilometres from 1000m up", () => {
    expect(formatDistance(1000)).toBe("1km");
    expect(formatDistance(1500)).toBe("1.5km");
    expect(formatDistance(5000)).toBe("5km");
  });
});

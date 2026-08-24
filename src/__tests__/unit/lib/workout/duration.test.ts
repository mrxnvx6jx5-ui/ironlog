import { describe, expect, it } from "vitest";
import {
  describePrescription,
  durationQualifier,
  formatDuration,
  isDurationText,
  isTimed,
  isTimedMovement,
  parseDuration,
} from "@/lib/workout/duration";

describe("parseDuration", () => {
  it("reads seconds however they're written", () => {
    expect(parseDuration("30s")).toBe(30);
    expect(parseDuration("30 s")).toBe(30);
    expect(parseDuration("45 sec")).toBe(45);
    expect(parseDuration("45secs")).toBe(45);
    expect(parseDuration("20 second")).toBe(20);
    expect(parseDuration("20 seconds")).toBe(20);
    expect(parseDuration("  60S  ")).toBe(60);
  });

  it("reads minutes", () => {
    expect(parseDuration("1 min")).toBe(60);
    expect(parseDuration("2minutes")).toBe(120);
    expect(parseDuration("1.5 min")).toBe(90);
    expect(parseDuration("3m")).toBe(180);
  });

  it("reads a clock", () => {
    expect(parseDuration("1:30")).toBe(90);
    expect(parseDuration("0:45")).toBe(45);
    expect(parseDuration("10:00")).toBe(600);
  });

  it("takes the lead value of a range, like reps do", () => {
    expect(parseDuration("30-45s")).toBe(30);
    expect(parseDuration("20–30 sec")).toBe(20);
  });

  /**
   * The one that matters. A bare number has always meant reps, and reading it
   * as seconds would silently convert every set in every program.
   */
  it("treats a bare number as reps, never as time", () => {
    expect(parseDuration("30")).toBeNull();
    expect(parseDuration("8")).toBeNull();
    expect(parseDuration("8-10")).toBeNull();
    expect(parseDuration("12")).toBeNull();
  });

  it("reads time through a trailing qualifier", () => {
    // The shape that exposed this: the unit is adjacent to the number, but the
    // string carries an instruction after it.
    expect(parseDuration("12s each side")).toBe(12);
    expect(parseDuration("30 sec each side")).toBe(30);
    expect(parseDuration("45s per leg")).toBe(45);
    expect(parseDuration("20s/side")).toBe(20);
    expect(parseDuration("1 min each arm")).toBe(60);
    expect(parseDuration("30-45s each side")).toBe(30);
    expect(parseDuration("12 seconds each way")).toBe(12);
  });

  it("still refuses a bare number that merely has a qualifier", () => {
    // "12 each side" is twelve reps a side, not twelve seconds. The qualifier
    // must not be what decides it.
    expect(parseDuration("12 each side")).toBeNull();
    expect(parseDuration("8-10 each leg")).toBeNull();
    expect(parseDuration("10 per arm")).toBeNull();
  });

  it("does not read a non-time unit as seconds", () => {
    // "rounds" ends in an s, which a looser parser reads as 5 seconds.
    expect(parseDuration("5 rounds")).toBeNull();
    expect(parseDuration("3 sets")).toBeNull();
  });

  it("refuses what it can't read rather than guessing", () => {
    expect(parseDuration("AMRAP")).toBeNull();
    expect(parseDuration("max")).toBeNull();
    expect(parseDuration("")).toBeNull();
    expect(parseDuration(null)).toBeNull();
    expect(parseDuration(undefined)).toBeNull();
    expect(parseDuration("to failure")).toBeNull();
    // Not a clock — seconds must be two digits and under 60.
    expect(parseDuration("1:70")).toBeNull();
    expect(parseDuration("1:5")).toBeNull();
  });

  it("rejects nonsense values instead of storing them", () => {
    expect(parseDuration("0s")).toBeNull();
    expect(parseDuration("-30s")).toBeNull();
  });

  it("caps an absurd duration at an hour", () => {
    expect(parseDuration("500 min")).toBe(3600);
  });

  it("isDurationText agrees with the parser", () => {
    expect(isDurationText("30s")).toBe(true);
    expect(isDurationText("30")).toBe(false);
  });
});

describe("durationQualifier", () => {
  it("recovers the instruction that rewriting reps would destroy", () => {
    expect(durationQualifier("12s each side")).toBe("each side");
    expect(durationQualifier("45s per leg")).toBe("per leg");
    expect(durationQualifier("20s/side")).toBe("side");
    expect(durationQualifier("30-45s each side")).toBe("each side");
  });

  it("is empty when there's nothing to preserve", () => {
    expect(durationQualifier("30s")).toBe("");
    expect(durationQualifier("1 min")).toBe("");
  });

  it("is empty for anything that isn't a duration", () => {
    expect(durationQualifier("12 each side")).toBe("");
    expect(durationQualifier("8-10")).toBe("");
  });
});

describe("formatDuration", () => {
  it("uses seconds under a minute and m:ss above", () => {
    expect(formatDuration(30)).toBe("30s");
    expect(formatDuration(59)).toBe("59s");
    expect(formatDuration(60)).toBe("1:00");
    expect(formatDuration(90)).toBe("1:30");
    expect(formatDuration(605)).toBe("10:05");
  });

  it("survives nothing", () => {
    expect(formatDuration(null)).toBe("0s");
    expect(formatDuration(undefined)).toBe("0s");
  });
});

describe("describePrescription", () => {
  it("shows time for a held movement and reps for everything else", () => {
    expect(describePrescription(3, "1", 30)).toBe("3 × 30s");
    expect(describePrescription(3, "8-10", null)).toBe("3 × 8-10");
    expect(describePrescription(4, "5")).toBe("4 × 5");
  });
});

describe("isTimed", () => {
  it("is true only for a real, positive duration", () => {
    expect(isTimed({ durationSeconds: 30 })).toBe(true);
    expect(isTimed({ durationSeconds: 0 })).toBe(false);
    expect(isTimed({ durationSeconds: null })).toBe(false);
    expect(isTimed({})).toBe(false);
  });
});

describe("isTimedMovement", () => {
  it("recognises movements that are held", () => {
    for (const name of [
      "Plank", "Side Plank", "Weighted Plank", "Hollow Hold", "Wall Sit",
      "Farmer's Carry", "Suitcase Carry", "Dead Hang", "Couch Stretch", "Child's Pose",
    ]) {
      expect(isTimedMovement(name), name).toBe(true);
    }
  });

  it("leaves repeated movements alone", () => {
    for (const name of [
      "Back Barbell Squat", "Barbell Bench Press", "Dumbbell Biceps Curl",
      "Leg Press", "Lat Pulldown", "Power Clean",
    ]) {
      expect(isTimedMovement(name), name).toBe(false);
    }
  });

  it("does not drag a whole family in with one timed member", () => {
    // A wall sit is timed; squats in general are not.
    expect(isTimedMovement("Wall Sit")).toBe(true);
    expect(isTimedMovement("Front Squat")).toBe(false);
  });
});

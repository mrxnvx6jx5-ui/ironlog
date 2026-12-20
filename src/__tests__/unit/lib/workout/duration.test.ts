import { describe, expect, it } from "vitest";
import {
  describePrescription,
  durationQualifier,
  isPerSide,
  isPerSideText,
  normaliseTimedPrescription,
  setStride,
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
  });

  it("does not read bare 'm' as minutes — that's metres (see distance.ts)", () => {
    expect(parseDuration("3m")).toBeNull();
    expect(parseDuration("20m")).toBeNull();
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

  it("shows distance for a distance-based movement", () => {
    expect(describePrescription(3, "1", null, 20)).toBe("3 × 20m");
    expect(describePrescription(2, "1", null, 1500)).toBe("2 × 1.5km");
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

describe("isPerSideText", () => {
  it("reads the qualifier out of the prescription string", () => {
    for (const reps of [
      "30s each side", "30s per side", "30s/side", "30s each leg",
      "30s per arm", "45s every side", "20s/leg",
    ]) {
      expect(isPerSideText(reps)).toBe(true);
    }
  });

  it("reads it out of notes, where the timed migration parks it", () => {
    // The migration rewrites reps to "1" and appends the qualifier to notes.
    expect(isPerSideText("1", "each side")).toBe(true);
    expect(isPerSideText("1", "Brace hard · each side")).toBe(true);
    expect(isPerSideText("1", "side")).toBe(true); // from "20s/side"
  });

  it("does not turn a side plank into a two-sided movement", () => {
    // The whole-segment rule is what keeps these single-sided. A loose search
    // for "side" in free text would catch every one of them.
    expect(isPerSideText("1", "Side plank")).toBe(false);
    expect(isPerSideText("1", "Keep the left side down")).toBe(false);
    expect(isPerSideText("1", "Chest up · slow eccentric")).toBe(false);
    expect(isPerSideText("30s")).toBe(false);
    expect(isPerSideText("")).toBe(false);
  });
});

describe("isPerSide", () => {
  it("only splits timed work, never a rep count", () => {
    // "10 each side" already logs a number the athlete types; splitting it
    // would change how every existing lunge is recorded.
    expect(isPerSide({ reps: "10 each side", durationSeconds: null })).toBe(false);
    expect(isPerSide({ reps: "30s each side", durationSeconds: 30 })).toBe(true);
    expect(isPerSide({ reps: "1", notes: "each side", durationSeconds: 30 })).toBe(true);
    expect(isPerSide({ reps: "1", notes: "each side", durationSeconds: null })).toBe(false);
    expect(isPerSide({ reps: "30s", durationSeconds: 30 })).toBe(false);
  });
});

describe("setStride", () => {
  it("is 2 only for a timed per-side movement", () => {
    expect(setStride({ reps: "30s each side", durationSeconds: 30 })).toBe(2);
    expect(setStride({ reps: "30s", durationSeconds: 30 })).toBe(1);
    expect(setStride({ reps: "10 each side", durationSeconds: null })).toBe(1);
  });
});

describe("isPerSide, once the column exists", () => {
  it("trusts the column over re-reading the prose", () => {
    // The point of the column: a migrated row says so outright, and a coach can
    // edit the note without silently changing how the set is logged.
    expect(isPerSide({ reps: "1", perSide: true, durationSeconds: 30 })).toBe(true);
    expect(isPerSide({ reps: "1", notes: "brace hard", perSide: true, durationSeconds: 30 })).toBe(true);
  });

  it("still reads the qualifier on rows the migration hasn't reached", () => {
    // Freestyle and hand-edited rows don't set the column, and the migration
    // may not have been run yet — those must not silently lose their second side.
    expect(isPerSide({ reps: "30s each side", perSide: false, durationSeconds: 30 })).toBe(true);
    expect(isPerSide({ reps: "1", notes: "each side", durationSeconds: 30 })).toBe(true);
  });

  it("is still timed-only, column or not", () => {
    expect(isPerSide({ reps: "10 each side", perSide: true, durationSeconds: null })).toBe(false);
  });

  it("is false for an ordinary two-sided hold", () => {
    expect(isPerSide({ reps: "1", perSide: false, durationSeconds: 30 })).toBe(false);
  });
});

describe("setStride, once the column exists", () => {
  it("follows the column", () => {
    expect(setStride({ reps: "1", perSide: true, durationSeconds: 30 })).toBe(2);
    expect(setStride({ reps: "1", perSide: false, durationSeconds: 30 })).toBe(1);
  });
});

describe("normaliseTimedPrescription", () => {
  /**
   * The one function every place an Exercise row gets written calls to decide
   * "reps box, or clock" — AI generation, a hand-added exercise, a freestyle
   * session, a mid-workout pull-in. Regression-tested directly rather than
   * only through whichever route happened to call it, because it used to be
   * copy-pasted with small drifts between two of them.
   */

  it("passes a plain rep prescription through untouched", () => {
    const r = normaliseTimedPrescription({ reps: "8-10" }, "Back Squat");
    expect(r).toEqual({
      reps: "8-10", durationSeconds: null, distanceMeters: null, perSide: false, notes: undefined,
    });
  });

  it("trusts an explicit distanceMeters over anything in reps", () => {
    const r = normaliseTimedPrescription({ reps: "some junk", distanceMeters: 20 }, "Suitcase Carry");
    expect(r.distanceMeters).toBe(20);
    expect(r.durationSeconds).toBeNull();
    expect(r.reps).toBe("1");
  });

  it("recovers a distance the model left sitting in reps text, not a duration", () => {
    // The actual bug: "20m" used to be read as 20 MINUTES (1200s) because "m"
    // was in the minute-unit set. It must land as distanceMeters now, and
    // durationSeconds must stay null.
    const r = normaliseTimedPrescription({ reps: "20m" }, "Suitcase Carry");
    expect(r.distanceMeters).toBe(20);
    expect(r.durationSeconds).toBeNull();
    expect(r.reps).toBe("1");
  });

  it("reads a kilometre prescription as metres", () => {
    const r = normaliseTimedPrescription({ reps: "1.5km" }, "Farmer's Carry");
    expect(r.distanceMeters).toBe(1500);
  });

  it("carries an each-side qualifier into notes for a distance prescription too", () => {
    const r = normaliseTimedPrescription({ reps: "20m each side" }, "Suitcase Carry");
    expect(r.distanceMeters).toBe(20);
    expect(r.perSide).toBe(true);
    expect(r.notes).toBe("each side");
    expect(r.reps).toBe("1");
  });

  it("still falls back to the timed default when a hold movement has neither time nor distance", () => {
    // "Suitcase Carry" matches the timed-name patterns (it contains "carry")
    // and, given nothing explicit, must still default to a timed hold exactly
    // as before — adding distance support must not change this case.
    const r = normaliseTimedPrescription({ reps: "10" }, "Suitcase Carry");
    expect(r.durationSeconds).toBe(30);
    expect(r.distanceMeters).toBeNull();
  });

  it("trusts an explicit durationSeconds over anything in reps", () => {
    const r = normaliseTimedPrescription({ reps: "some junk", durationSeconds: 45 }, "Plank");
    expect(r.durationSeconds).toBe(45);
    expect(r.reps).toBe("1");
  });

  it("recovers a duration the model left sitting in reps text", () => {
    // This is the case the AMRAP rule depends on being caught: a "timed"
    // exercise that only LOOKS rep-based until this runs.
    const r = normaliseTimedPrescription({ reps: "30s" }, "Wall Sit");
    expect(r.durationSeconds).toBe(30);
    expect(r.reps).toBe("1");
  });

  it("defaults a movement the library names as a hold, even with no time anywhere", () => {
    const r = normaliseTimedPrescription({ reps: "10" }, "Front Plank");
    expect(r.durationSeconds).toBe(30);
    expect(r.reps).toBe("1");
  });

  it("carries an each-side qualifier into notes and sets perSide", () => {
    const r = normaliseTimedPrescription({ reps: "30s each side" }, "Side Plank");
    expect(r.perSide).toBe(true);
    expect(r.notes).toBe("each side");
    expect(r.reps).toBe("1");
  });

  it("appends the qualifier to existing notes rather than replacing them", () => {
    const r = normaliseTimedPrescription({ reps: "30s each side", notes: "Brace hard" }, "Side Plank");
    expect(r.notes).toBe("Brace hard · each side");
  });

  it("doesn't duplicate the qualifier if it's already in notes", () => {
    const r = normaliseTimedPrescription({ reps: "30s each side", notes: "Cue: each side" }, "Side Plank");
    expect(r.notes).toBe("Cue: each side");
  });

  it("is never per-side for a plain rep count, whatever the wording", () => {
    const r = normaliseTimedPrescription({ reps: "10 each side" }, "Dumbbell Lunge");
    expect(r.durationSeconds).toBeNull();
    expect(r.perSide).toBe(false);
    expect(r.reps).toBe("10 each side");
  });
});

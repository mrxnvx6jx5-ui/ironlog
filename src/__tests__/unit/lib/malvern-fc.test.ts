import { describe, expect, it } from "vitest";
import { isMalvernFcDay, normaliseMalvernFcSections } from "@/lib/malvern-fc";

describe("isMalvernFcDay", () => {
  it("is true only for Tuesday", () => {
    // 2026-11-03 is a Tuesday.
    expect(isMalvernFcDay(new Date(2026, 10, 3))).toBe(true);
    expect(isMalvernFcDay(new Date(2026, 10, 2))).toBe(false); // Monday
    expect(isMalvernFcDay(new Date(2026, 10, 4))).toBe(false); // Wednesday
  });
});

describe("normaliseMalvernFcSections", () => {
  it("passes a well-formed sections array through unchanged in shape", () => {
    const raw = [
      { name: "Warm-up", exercises: [{ name: "Jog", sets: "1", reps: "5 min", notes: "" }] },
    ];
    expect(normaliseMalvernFcSections(raw)).toEqual(raw);
  });

  it("degrades to an empty array for anything that isn't an array", () => {
    expect(normaliseMalvernFcSections(null)).toEqual([]);
    expect(normaliseMalvernFcSections(undefined)).toEqual([]);
    expect(normaliseMalvernFcSections("not an array")).toEqual([]);
    expect(normaliseMalvernFcSections({ sections: [] })).toEqual([]);
  });

  it("drops non-object entries rather than throwing on them", () => {
    expect(normaliseMalvernFcSections([null, "junk", 42, { name: "Round 1", exercises: [] }])).toEqual([
      { name: "Round 1", exercises: [] },
    ]);
  });

  it("fills in missing or wrongly-typed fields rather than letting them leak through", () => {
    const raw = [{ name: 5, exercises: [{ name: "Burpees" }, "junk"] }];
    expect(normaliseMalvernFcSections(raw)).toEqual([
      { name: "", exercises: [{ name: "Burpees", sets: "", reps: "", notes: "" }] },
    ]);
  });

  it("treats a missing exercises array as empty", () => {
    expect(normaliseMalvernFcSections([{ name: "Finisher" }])).toEqual([{ name: "Finisher", exercises: [] }]);
  });
});

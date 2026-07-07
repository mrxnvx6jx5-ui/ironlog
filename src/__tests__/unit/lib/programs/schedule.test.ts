import { describe, expect, it } from "vitest";
import { weekdayLayout, dateKey, nextMonday, blockSchedule } from "@/lib/programs/schedule";

describe("weekdayLayout", () => {
  it("spaces sessions with rest days for common counts", () => {
    expect(weekdayLayout(3)).toEqual([0, 2, 4]); // Mon/Wed/Fri
    expect(weekdayLayout(4)).toEqual([0, 1, 3, 4]); // Mon/Tue/Thu/Fri
    expect(weekdayLayout(1)).toEqual([0]);
  });
  it("returns [] for zero/negative", () => {
    expect(weekdayLayout(0)).toEqual([]);
    expect(weekdayLayout(-2)).toEqual([]);
  });
  it("caps at 7 days for oversized counts", () => {
    expect(weekdayLayout(9)).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });
});

describe("dateKey", () => {
  it("formats local YYYY-MM-DD", () => {
    expect(dateKey(new Date(2026, 6, 6))).toBe("2026-07-06"); // month is 0-based
    expect(dateKey(new Date(2026, 0, 3))).toBe("2026-01-03");
  });
});

describe("nextMonday", () => {
  it("returns the same day when it's already Monday", () => {
    expect(dateKey(nextMonday(new Date(2026, 6, 6)))).toBe("2026-07-06"); // Mon 6 Jul 2026
  });
  it("advances to the upcoming Monday midweek", () => {
    expect(dateKey(nextMonday(new Date(2026, 6, 8)))).toBe("2026-07-13"); // Wed → next Mon
  });
  it("advances from Sunday to the next day", () => {
    expect(dateKey(nextMonday(new Date(2026, 6, 12)))).toBe("2026-07-13"); // Sun → Mon
  });
});

describe("blockSchedule", () => {
  it("places 3 sessions across each week of the block with rest days", () => {
    const start = new Date(2026, 6, 6); // Mon 6 Jul
    const slots = blockSchedule(start, 2, 3);
    expect(slots).toHaveLength(6); // 3 sessions × 2 weeks
    // Week 1: Mon/Wed/Fri
    expect(slots.slice(0, 3)).toEqual([
      { sessionIndex: 0, date: "2026-07-06" },
      { sessionIndex: 1, date: "2026-07-08" },
      { sessionIndex: 2, date: "2026-07-10" },
    ]);
    // Week 2: +7 days
    expect(slots.slice(3)).toEqual([
      { sessionIndex: 0, date: "2026-07-13" },
      { sessionIndex: 1, date: "2026-07-15" },
      { sessionIndex: 2, date: "2026-07-17" },
    ]);
  });
  it("returns nothing for zero weeks", () => {
    expect(blockSchedule(new Date(2026, 6, 6), 0, 3)).toEqual([]);
  });
});

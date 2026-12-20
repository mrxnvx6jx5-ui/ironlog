import { describe, expect, it } from "vitest";
import {
  weekdayLayout, dateKey, nextMonday, blockSchedule,
  addDays, resumeMondayAfterBreak, shiftPastBreak,
} from "@/lib/programs/schedule";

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

describe("addDays", () => {
  it("adds and subtracts days, crossing month/year boundaries", () => {
    expect(dateKey(addDays(new Date(2026, 6, 6), 1))).toBe("2026-07-07");
    expect(dateKey(addDays(new Date(2026, 6, 31), 1))).toBe("2026-08-01");
    expect(dateKey(addDays(new Date(2026, 11, 31), 1))).toBe("2027-01-01");
    expect(dateKey(addDays(new Date(2026, 6, 6), -1))).toBe("2026-07-05");
  });
});

describe("resumeMondayAfterBreak", () => {
  it("resumes the week after a break ending mid-week", () => {
    // Wed 8 Jul 2026 -> next Monday is 13 Jul, the week after.
    expect(dateKey(resumeMondayAfterBreak(new Date(2026, 6, 8)))).toBe("2026-07-13");
  });
  it("resumes the week after when the break ends on a Sunday", () => {
    // Sun 12 Jul 2026 (end of the week starting Mon 6 Jul) -> Mon 13 Jul.
    expect(dateKey(resumeMondayAfterBreak(new Date(2026, 6, 12)))).toBe("2026-07-13");
  });
  it("skips a full week when the break ends exactly on a Monday", () => {
    // A break ending ON Monday 6 Jul is still IN that week — resuming the next
    // day (6 Jul) would be the same week, not "the following week".
    expect(dateKey(resumeMondayAfterBreak(new Date(2026, 6, 6)))).toBe("2026-07-13");
  });
});

describe("shiftPastBreak", () => {
  it("preserves weekday-of-week and week spacing, anchored to the resume Monday", () => {
    // A 3-session program (Mon/Wed/Fri) mid-block: two affected weeks,
    // sessions 0,1,2 each week. Break ends Wed 8 Jul -> resume Mon 13 Jul.
    const rows = [
      { id: "a", date: "2026-07-06", sessionOrder: 0 }, // Mon, week 1
      { id: "b", date: "2026-07-08", sessionOrder: 1 }, // Wed, week 1
      { id: "c", date: "2026-07-10", sessionOrder: 2 }, // Fri, week 1
      { id: "d", date: "2026-07-13", sessionOrder: 0 }, // Mon, week 2
      { id: "e", date: "2026-07-15", sessionOrder: 1 }, // Wed, week 2
    ];
    const result = shiftPastBreak(rows, new Date(2026, 6, 8), 3);
    expect(result).toEqual([
      { id: "a", date: "2026-07-13" }, // resume Monday
      { id: "b", date: "2026-07-15" }, // still Wednesday
      { id: "c", date: "2026-07-17" }, // still Friday
      { id: "d", date: "2026-07-20" }, // one week later, still Monday
      { id: "e", date: "2026-07-22" }, // one week later, still Wednesday
    ]);
  });

  it("keeps a session's weekday even when the break starts mid-week", () => {
    // Only the Friday of week 1 and both of week 2 are affected (break
    // starts Thu 9 Jul) — the Friday row alone still defines week 0.
    const rows = [
      { id: "c", date: "2026-07-10", sessionOrder: 2 }, // Fri, week 1
      { id: "d", date: "2026-07-13", sessionOrder: 0 }, // Mon, week 2
      { id: "e", date: "2026-07-15", sessionOrder: 1 }, // Wed, week 2
    ];
    const result = shiftPastBreak(rows, new Date(2026, 6, 20), 3); // break ends Mon 20 Jul
    // Resume Monday: nextMonday(21 Jul) = Mon 27 Jul.
    expect(result).toEqual([
      { id: "c", date: "2026-07-31" }, // week 0's Friday
      { id: "d", date: "2026-08-03" }, // week 1's Monday
      { id: "e", date: "2026-08-05" }, // week 1's Wednesday
    ]);
  });

  it("is a no-op shape for a single affected row", () => {
    const result = shiftPastBreak(
      [{ id: "only", date: "2026-07-08", sessionOrder: 1 }], // Wed
      new Date(2026, 6, 8),
      3,
    );
    expect(result).toEqual([{ id: "only", date: "2026-07-15" }]); // next Wed, after resume Mon 13 Jul
  });
});

import { describe, expect, it } from "vitest";
import { blockProgress, shortDate, type ScheduledRow } from "@/lib/programs/block-progress";

function row(over: Partial<ScheduledRow> & { date: string; id: string }): ScheduledRow {
  return {
    sessionId: `s-${over.id}`,
    sessionName: "Day 1 – Push",
    programName: "Autumn Block",
    completed: false,
    week: 1,
    totalWeeks: 4,
    focus: "Accumulation",
    ...over,
  };
}

// Mon 2026-08-24 is "today" throughout.
const TODAY = "2026-08-24";

const BLOCK: ScheduledRow[] = [
  row({ id: "a", date: "2026-08-17", completed: true }),
  row({ id: "b", date: "2026-08-19", completed: true }),
  row({ id: "c", date: "2026-08-21", completed: false }), // past, never logged
  row({ id: "d", date: "2026-08-24", week: 2, sessionName: "Day 1 – Push" }), // today
  row({ id: "e", date: "2026-08-26", week: 2, sessionName: "Day 2 – Pull" }),
  row({ id: "f", date: "2026-08-28", week: 2, sessionName: "Day 3 – Legs" }),
];

describe("blockProgress", () => {
  it("counts what's done against the whole block", () => {
    const b = blockProgress(BLOCK, TODAY)!;
    expect(b.sessionsDone).toBe(2);
    expect(b.sessionsTotal).toBe(6);
    expect(b.programName).toBe("Autumn Block");
  });

  it("reads the week from today's session", () => {
    const b = blockProgress(BLOCK, TODAY)!;
    expect(b.week).toBe(2);
    expect(b.totalWeeks).toBe(4);
    expect(b.focus).toBe("Accumulation");
  });

  it("counts what's left this week without counting the ones already missed", () => {
    const b = blockProgress(BLOCK, TODAY)!;
    // Mon 24th (today), Wed 26th, Fri 28th — the 21st is last week and missed.
    expect(b.remainingThisWeek).toBe(3);
    expect(b.missed).toBe(1);
  });

  it("keeps missed sessions in the list, flagged", () => {
    const b = blockProgress(BLOCK, TODAY)!;
    const missed = b.upcoming.find((s) => s.id === "c");
    expect(missed?.missed).toBe(true);
    // The count and the list must agree — hiding it would make them disagree.
    expect(b.upcoming).toHaveLength(4);
  });

  it("marks today", () => {
    const b = blockProgress(BLOCK, TODAY)!;
    expect(b.upcoming.find((s) => s.isToday)?.id).toBe("d");
  });

  it("scopes to the block the session being trained belongs to", () => {
    const mixed = [
      ...BLOCK,
      row({ id: "x", date: "2026-08-25", programName: "Other Block", sessionId: "s-x", totalWeeks: 8 }),
    ];
    const b = blockProgress(mixed, TODAY, { sessionId: "s-x" })!;
    expect(b.programName).toBe("Other Block");
    expect(b.sessionsTotal).toBe(1);
  });

  it("does not merge two blocks into a week count true of neither", () => {
    const mixed = [...BLOCK, row({ id: "x", date: "2026-08-25", programName: "Other Block", totalWeeks: 8 })];
    const b = blockProgress(mixed, TODAY, { sessionId: "s-d" })!;
    expect(b.totalWeeks).toBe(4);
    expect(b.sessionsTotal).toBe(6);
  });

  it("caps the list but not the counts", () => {
    const b = blockProgress(BLOCK, TODAY, { limit: 2 })!;
    expect(b.upcoming).toHaveLength(2);
    expect(b.sessionsTotal).toBe(6);
  });

  it("handles a finished block", () => {
    const done = BLOCK.map((r) => ({ ...r, completed: true }));
    const b = blockProgress(done, TODAY)!;
    expect(b.upcoming).toEqual([]);
    expect(b.sessionsDone).toBe(b.sessionsTotal);
    expect(b.missed).toBe(0);
  });

  it("returns null when there's no schedule at all", () => {
    expect(blockProgress([], TODAY)).toBeNull();
    expect(blockProgress(undefined as unknown as ScheduledRow[], TODAY)).toBeNull();
  });

  it("survives a block with no week numbers", () => {
    const plain = BLOCK.map((r) => ({ ...r, week: null, totalWeeks: null, focus: null }));
    const b = blockProgress(plain, TODAY)!;
    expect(b.week).toBeNull();
    expect(b.totalWeeks).toBeNull();
    expect(b.sessionsTotal).toBe(6);
  });
});

describe("shortDate", () => {
  it("names the day so a date in a list is unambiguous", () => {
    expect(shortDate("2026-08-24")).toMatch(/Mon/);
    expect(shortDate("2026-08-24")).toMatch(/24/);
  });

  it("gives back nonsense rather than throwing on it", () => {
    expect(shortDate("not-a-date")).toBe("not-a-date");
  });
});

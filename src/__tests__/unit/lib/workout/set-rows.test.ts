import { describe, expect, it } from "vitest";
import {
  DEFAULT_TIMED_SECONDS, normaliseStride, roundCount, roundRows, setRows, timerTarget,
} from "@/lib/workout/set-rows";

/**
 * The exercise card and the superset block both ask this module how a set array
 * divides up. They used to answer it separately, which is how the clock ended
 * up on one and not the other.
 */

const entries = (n: number) => Array.from({ length: n }, (_, i) => ({ id: i }));

describe("setRows", () => {
  it("leaves a two-sided movement one row a round, with no side", () => {
    expect(setRows(entries(3), 1)).toEqual([
      { index: 0, entry: { id: 0 }, round: 0, side: null },
      { index: 1, entry: { id: 1 }, round: 1, side: null },
      { index: 2, entry: { id: 2 }, round: 2, side: null },
    ]);
  });

  it("pairs a per-side movement left-first", () => {
    expect(setRows(entries(4), 2).map((r) => `${r.round}${r.side}`)).toEqual([
      "0L", "0R", "1L", "1R",
    ]);
  });

  it("derives side from position, so left always leads", () => {
    // The invariant the athlete relies on: whatever has happened to the array,
    // the first row of a round is the left side.
    for (const n of [2, 4, 6, 8]) {
      const rows = setRows(entries(n), 2);
      expect(rows.filter((r) => r.side === "L").map((r) => r.index)).toEqual(
        rows.filter((_, i) => i % 2 === 0).map((r) => r.index),
      );
    }
  });

  it("treats a nonsense stride as one", () => {
    for (const bad of [0, -1, NaN, 0.4]) {
      expect(normaliseStride(bad)).toBe(1);
      expect(setRows(entries(2), bad).every((r) => r.side === null)).toBe(true);
    }
  });
});

describe("roundRows", () => {
  it("gives the card and the block the same rows for a round", () => {
    // Parity, stated directly: the block asks for one round, the card renders
    // them all — and they must agree about what is in that round.
    const all = setRows(entries(6), 2);
    for (const round of [0, 1, 2]) {
      expect(roundRows(entries(6), 2, round)).toEqual(all.filter((r) => r.round === round));
    }
  });

  it("runs out rather than wrapping", () => {
    expect(roundRows(entries(4), 2, 2)).toEqual([]);
  });

  it("returns a lone left row when a pair is half-built", () => {
    // Shouldn't happen — rounds are added and removed as pairs — but a half
    // pair must render as the LEFT side, not silently as a whole round.
    const rows = roundRows(entries(3), 2, 1);
    expect(rows).toHaveLength(1);
    expect(rows[0].side).toBe("L");
  });
});

describe("roundCount", () => {
  it("counts rounds, not entries", () => {
    expect(roundCount(6, 2)).toBe(3);
    expect(roundCount(6, 1)).toBe(6);
    expect(roundCount(0, 2)).toBe(0);
    expect(roundCount(3, 2)).toBe(2); // a half pair still occupies a round
  });
});

describe("timerTarget", () => {
  it("prefers the entry's own seconds — a retarget, or what was held", () => {
    expect(timerTarget({ seconds: "45" }, { durationSeconds: 30 })).toBe(45);
  });

  it("falls back to the prescription, then to a floor", () => {
    expect(timerTarget({}, { durationSeconds: 30 })).toBe(30);
    expect(timerTarget(undefined, { durationSeconds: 30 })).toBe(30);
    expect(timerTarget({}, { durationSeconds: null })).toBe(DEFAULT_TIMED_SECONDS);
  });

  it("never hands the clock a zero", () => {
    // A clock reading 0:00 can't be started, which would strand the set.
    expect(timerTarget({ seconds: "0" }, { durationSeconds: 0 })).toBe(DEFAULT_TIMED_SECONDS);
    expect(timerTarget({ seconds: "" }, { durationSeconds: null })).toBe(DEFAULT_TIMED_SECONDS);
  });
});

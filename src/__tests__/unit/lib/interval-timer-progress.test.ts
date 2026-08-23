import { describe, expect, it } from "vitest";
import {
  elapsedSeconds,
  idleState,
  progressFraction,
  remainingSeconds,
  roundDuration,
  startState,
  tick,
  totalDuration,
  type TimerConfig,
  type TimerState,
} from "@/lib/workout/interval-timer";

/**
 * The session-level readouts: total run time, time left, percent complete.
 *
 * These are derived from the state rather than counted by the tick, so the
 * property that matters is that elapsed + remaining always equals the total —
 * at every second of a run, through both kinds of rest, and after a pause.
 */

/** 3 rounds × 3 sets of 30s work / 15s rest, 60s between rounds. */
const CFG: TimerConfig = { work: 30, rest: 15, sets: 3, rounds: 3, roundRest: 60 };
/** The degenerate interval: one set per round, so the gap falls back to rest. */
const INTERVAL: TimerConfig = { work: 40, rest: 80, sets: 1, rounds: 8, roundRest: 0 };

describe("totalDuration", () => {
  it("counts work, between-set rest and between-round gaps", () => {
    // Round = 3×30 + 2×15 = 120. Run = 3×120 + 2×60 = 480.
    expect(roundDuration(CFG)).toBe(120);
    expect(totalDuration(CFG)).toBe(480);
  });

  it("does not add a trailing rest after the last round", () => {
    // 8×40 work + 7×80 gaps = 880. A ninth gap would be 80s of nothing.
    expect(totalDuration(INTERVAL)).toBe(880);
  });

  it("uses rest as the round gap when roundRest is unset", () => {
    expect(totalDuration({ work: 60, rest: 30, sets: 1, rounds: 2, roundRest: 0 })).toBe(150);
  });

  it("handles a single round with a single set", () => {
    expect(totalDuration({ work: 45, rest: 20, sets: 1, rounds: 1, roundRest: 30 })).toBe(45);
  });
});

/** Tick a run from the start, asserting the invariant at every second. */
function walk(cfg: TimerConfig) {
  const total = totalDuration(cfg);
  let s: TimerState = startState(cfg);
  let seen = 0;
  for (let i = 0; i < total * 2 && s.phase !== "done"; i++) {
    expect(elapsedSeconds(s, cfg) + remainingSeconds(s, cfg)).toBe(total);
    expect(elapsedSeconds(s, cfg)).toBe(seen);
    s = tick(s, cfg);
    seen++;
  }
  return { s, seen };
}

describe("elapsedSeconds", () => {
  it("is zero before the run starts and the full total once done", () => {
    expect(elapsedSeconds(idleState(), CFG)).toBe(0);
    expect(elapsedSeconds({ phase: "done", remaining: 0, set: 3, round: 3 }, CFG)).toBe(480);
  });

  it("advances exactly one second per tick across a full run", () => {
    const { s, seen } = walk(CFG);
    expect(s.phase).toBe("done");
    expect(seen).toBe(totalDuration(CFG));
  });

  it("stays in step through a rest-only interval", () => {
    const { s, seen } = walk(INTERVAL);
    expect(s.phase).toBe("done");
    expect(seen).toBe(totalDuration(INTERVAL));
  });

  it("counts the round gap as time served", () => {
    // 20s into the 60s gap after round 1: 120 work + 20 = 140.
    const s: TimerState = { phase: "roundrest", remaining: 40, set: 3, round: 1 };
    expect(elapsedSeconds(s, CFG)).toBe(140);
  });

  it("counts a between-set rest as time served", () => {
    // Round 2, resting after set 1: 180 (round 1 + gap) + 30 work + 5 rest.
    const s: TimerState = { phase: "rest", remaining: 10, set: 1, round: 2 };
    expect(elapsedSeconds(s, CFG)).toBe(215);
  });

  it("is unchanged by a pause — nothing about the state moves", () => {
    const s: TimerState = { phase: "work", remaining: 12, set: 2, round: 2 };
    expect(elapsedSeconds(s, CFG)).toBe(elapsedSeconds({ ...s }, CFG));
    expect(elapsedSeconds(s, CFG)).toBe(180 + 45 + 18);
  });
});

describe("remainingSeconds", () => {
  it("is the whole run before the first start", () => {
    expect(remainingSeconds(idleState(), CFG)).toBe(480);
  });

  it("is zero once done", () => {
    expect(remainingSeconds({ phase: "done", remaining: 0, set: 3, round: 3 }, CFG)).toBe(0);
  });

  it("never goes negative when the config shrinks under a live state", () => {
    // Editing rounds down to 1 while standing in round 3 would otherwise
    // produce a negative "time left".
    const s: TimerState = { phase: "work", remaining: 5, set: 3, round: 3 };
    expect(remainingSeconds(s, { ...CFG, rounds: 1 })).toBe(0);
  });
});

describe("progressFraction", () => {
  it("runs 0 to 1 across the session", () => {
    expect(progressFraction(idleState(), CFG)).toBe(0);
    expect(progressFraction({ phase: "roundrest", remaining: 60, set: 3, round: 1 }, CFG)).toBeCloseTo(120 / 480);
    expect(progressFraction({ phase: "done", remaining: 0, set: 3, round: 3 }, CFG)).toBe(1);
  });

  it("clamps rather than overshooting a shrunken config", () => {
    const s: TimerState = { phase: "work", remaining: 1, set: 3, round: 3 };
    expect(progressFraction(s, { ...CFG, rounds: 1 })).toBe(1);
  });
});

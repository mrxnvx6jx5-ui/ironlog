import { describe, expect, it } from "vitest";
import {
  completedRounds,
  completedSetsInRound,
  idleState,
  nextState,
  normaliseConfig,
  roundGap,
  roundGapIsPlainRest,
  startState,
  tick,
  type TimerConfig,
  type TimerState,
} from "@/lib/workout/interval-timer";

/**
 * Regression tests for two reported bugs:
 *   1. "8 × 40s work / 80s rest only counts the work, never the rest"
 *   2. "pausing resets completed rounds to zero"
 *
 * The first is the interesting one. With one set per round, `rest` was
 * unreachable — the machine only rested between SETS, and between ROUNDS it
 * used `roundRest`, which is 0 for a plain interval. So the configured 80s
 * never ran and work repeated back-to-back.
 */

/** The athlete's actual section: 8 rounds of 40s on, 80s off, one set each. */
const INTERVAL_8x40_80: TimerConfig = {
  work: 40, rest: 80, sets: 1, rounds: 8, roundRest: 0,
};

/** Run the machine to completion, recording each phase and its duration. */
function run(cfg: TimerConfig, maxTicks = 20000) {
  const phases: Array<{ phase: string; seconds: number; round: number }> = [];
  let s = startState(cfg);
  let current = { phase: s.phase, seconds: 0, round: s.round };
  for (let i = 0; i < maxTicks && s.phase !== "done"; i++) {
    // The second being ticked belongs to the phase we are leaving, not the one
    // we arrive in — count it before testing for a transition.
    current.seconds++;
    const next = tick(s, cfg);
    if (next.phase !== s.phase || next.round !== s.round || next.set !== s.set) {
      phases.push(current);
      current = { phase: next.phase, seconds: 0, round: next.round };
    }
    s = next;
  }
  phases.push(current);
  return { phases: phases.filter((p) => p.phase !== "done"), final: s };
}

describe("8 × 40s work / 80s rest — the reported bug", () => {
  it("counts the rest between rounds instead of skipping it", () => {
    const { phases } = run(INTERVAL_8x40_80);
    const rests = phases.filter((p) => p.phase === "roundrest");

    expect(rests.length, "no rest phase ran at all").toBe(7); // 8 rounds → 7 gaps
    for (const r of rests) expect(r.seconds).toBe(80);
  });

  it("alternates work and rest rather than running work back-to-back", () => {
    const { phases } = run(INTERVAL_8x40_80);
    expect(phases.map((p) => p.phase)).toEqual([
      "work", "roundrest", "work", "roundrest", "work", "roundrest", "work",
      "roundrest", "work", "roundrest", "work", "roundrest", "work", "roundrest", "work",
    ]);
  });

  it("runs all 8 rounds of work at 40 seconds each", () => {
    const { phases, final } = run(INTERVAL_8x40_80);
    const work = phases.filter((p) => p.phase === "work");
    expect(work).toHaveLength(8);
    for (const w of work) expect(w.seconds).toBe(40);
    expect(final.phase).toBe("done");
  });

  it("takes the full 8×40 + 7×80 seconds, not 8×40", () => {
    const { phases } = run(INTERVAL_8x40_80);
    const total = phases.reduce((a, p) => a + p.seconds, 0);
    expect(total).toBe(8 * 40 + 7 * 80); // 880s, previously 320s
  });

  it("labels the gap 'Rest' rather than 'Round rest' when a round is one set", () => {
    expect(roundGapIsPlainRest(INTERVAL_8x40_80)).toBe(true);
  });
});

describe("roundGap", () => {
  it("prefers an explicit round rest", () => {
    expect(roundGap({ ...INTERVAL_8x40_80, roundRest: 120 })).toBe(120);
  });

  it("falls back to the set rest when no round rest is configured", () => {
    expect(roundGap(INTERVAL_8x40_80)).toBe(80);
  });

  it("is zero when neither is configured", () => {
    expect(roundGap({ ...INTERVAL_8x40_80, rest: 0 })).toBe(0);
  });
});

describe("multi-set rounds still behave", () => {
  const cfg: TimerConfig = { work: 30, rest: 15, sets: 3, rounds: 2, roundRest: 60 };

  it("rests between sets and takes the long rest between rounds", () => {
    const { phases } = run(cfg);
    expect(phases.map((p) => `${p.phase}:${p.seconds}`)).toEqual([
      "work:30", "rest:15", "work:30", "rest:15", "work:30",
      "roundrest:60",
      "work:30", "rest:15", "work:30", "rest:15", "work:30",
    ]);
  });

  it("calls a real round rest by its name", () => {
    expect(roundGapIsPlainRest(cfg)).toBe(false);
  });
});

describe("zero rest goes straight into the next effort", () => {
  it("does not invent a one-second phantom rest phase", () => {
    // The old code did Math.max(1, roundRest), flickering through a 1s
    // round-rest on every transition.
    const cfg: TimerConfig = { work: 20, rest: 0, sets: 1, rounds: 3, roundRest: 0 };
    const { phases } = run(cfg);
    expect(phases.every((p) => p.phase === "work")).toBe(true);
    expect(phases).toHaveLength(3);
  });
});

describe("completedRounds — what pause must preserve", () => {
  const cfg = INTERVAL_8x40_80;

  it("is zero before anything has finished", () => {
    expect(completedRounds(idleState(), cfg)).toBe(0);
    expect(completedRounds(startState(cfg), cfg)).toBe(0);
  });

  it("counts only rounds actually finished, not the one in progress", () => {
    const midRound4: TimerState = { phase: "work", remaining: 12, set: 1, round: 4 };
    expect(completedRounds(midRound4, cfg)).toBe(3);
  });

  it("counts every round once done", () => {
    expect(completedRounds({ phase: "done", remaining: 0, set: 1, round: 8 }, cfg)).toBe(8);
  });

  it("survives a paused state being resumed unchanged", () => {
    // Pause/resume is "stop ticking, keep state" — the state must round-trip
    // through a pause with its round count intact, which is the second bug.
    const paused: TimerState = { phase: "roundrest", remaining: 40, set: 1, round: 5 };
    const resumed = tick(paused, cfg);
    expect(completedRounds(paused, cfg)).toBe(4);
    expect(resumed.round).toBe(5);
    expect(resumed.remaining).toBe(39);
  });
});

describe("completedSetsInRound", () => {
  // Needs sets > 1 to exercise the between-set `rest` path at all —
  // INTERVAL_8x40_80 is one set per round, which never reaches it.
  const cfg: TimerConfig = { work: 10, rest: 5, sets: 3, rounds: 2, roundRest: 20 };

  it("is zero before anything has finished", () => {
    expect(completedSetsInRound(idleState(), cfg)).toBe(0);
    expect(completedSetsInRound(startState(cfg), cfg)).toBe(0);
  });

  it("counts only sets actually finished, not the one in progress", () => {
    const midSet3: TimerState = { phase: "work", remaining: 4, set: 3, round: 1 };
    expect(completedSetsInRound(midSet3, cfg)).toBe(2);
  });

  it("doesn't count a set as done until its between-set rest also ends", () => {
    // Set 2's work just finished and its rest has started — same lag
    // completedRounds applies to a round's own gap.
    const restingAfterSet2: TimerState = { phase: "rest", remaining: 5, set: 2, round: 1 };
    expect(completedSetsInRound(restingAfterSet2, cfg)).toBe(1);
  });

  it("reads the FULL count during roundrest, unlike completedRounds — every set in the round is already done", () => {
    const betweenRounds: TimerState = { phase: "roundrest", remaining: 20, set: 3, round: 1 };
    expect(completedSetsInRound(betweenRounds, cfg)).toBe(3);
  });

  it("reads the full count once the timer is entirely done", () => {
    expect(completedSetsInRound({ phase: "done", remaining: 0, set: 3, round: 2 }, cfg)).toBe(3);
  });

  it("resets with each new round, not accumulating across the whole session", () => {
    const earlyInRound2: TimerState = { phase: "work", remaining: 8, set: 1, round: 2 };
    expect(completedSetsInRound(earlyInRound2, cfg)).toBe(0);
  });

  it("survives a paused state being resumed unchanged", () => {
    const paused: TimerState = { phase: "rest", remaining: 3, set: 1, round: 1 };
    const resumed = tick(paused, cfg);
    expect(completedSetsInRound(paused, cfg)).toBe(0);
    expect(resumed.set).toBe(1);
    expect(resumed.remaining).toBe(2);
  });
});

describe("normaliseConfig", () => {
  it("fills defaults for anything missing", () => {
    expect(normaliseConfig({})).toEqual({ work: 30, rest: 15, sets: 3, rounds: 3, roundRest: 60 });
  });

  it("keeps a zero rest, which is meaningful, while flooring the rest at zero", () => {
    expect(normaliseConfig({ rest: 0 }).rest).toBe(0);
    expect(normaliseConfig({ rest: -5 }).rest).toBe(0);
  });

  it("never produces a zero-length work period or round, which would stall", () => {
    const c = normaliseConfig({ work: 0, sets: 0, rounds: 0 });
    expect(c.work).toBeGreaterThan(0);
    expect(c.sets).toBeGreaterThanOrEqual(1);
    expect(c.rounds).toBeGreaterThanOrEqual(1);
  });

  it("rounds fractional seconds", () => {
    expect(normaliseConfig({ work: 40.6 }).work).toBe(41);
  });
});

describe("tick", () => {
  it("does nothing once idle or done", () => {
    const cfg = INTERVAL_8x40_80;
    const done: TimerState = { phase: "done", remaining: 0, set: 1, round: 8 };
    expect(tick(done, cfg)).toBe(done);
    const idle = idleState();
    expect(tick(idle, cfg)).toBe(idle);
  });

  it("decrements within a phase", () => {
    expect(tick({ phase: "work", remaining: 40, set: 1, round: 1 }, INTERVAL_8x40_80).remaining).toBe(39);
  });

  it("advances at the final second rather than resting on zero", () => {
    const s = tick({ phase: "work", remaining: 1, set: 1, round: 1 }, INTERVAL_8x40_80);
    expect(s.phase).toBe("roundrest");
    expect(s.remaining).toBe(80);
  });
});

describe("nextState terminal behaviour", () => {
  it("finishes after the last round's work", () => {
    const last: TimerState = { phase: "work", remaining: 1, set: 1, round: 8 };
    expect(nextState(last, INTERVAL_8x40_80).phase).toBe("done");
  });

  it("is a no-op once done", () => {
    const done: TimerState = { phase: "done", remaining: 0, set: 1, round: 8 };
    expect(nextState(done, INTERVAL_8x40_80)).toBe(done);
  });
});

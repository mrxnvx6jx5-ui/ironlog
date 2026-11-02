/**
 * Interval-timer state machine.
 *
 * Extracted from RoundTimer because it is pure, it is where the timer's bugs
 * were, and a state machine that advances on a 1Hz tick is close to untestable
 * once it's tangled up with React state.
 *
 * The vocabulary is two-level: a round is `sets` work periods separated by
 * `rest`, and rounds are separated by `roundRest`. A plain "8 × 40s on / 80s
 * off" interval is the degenerate case — one set per round — which is exactly
 * where the original implementation broke.
 */

export type TimerConfig = {
  work: number; // seconds of work per set
  rest: number; // seconds of rest between sets
  sets: number; // sets per round
  rounds: number; // number of rounds
  roundRest: number; // seconds of rest between rounds
};

export type Phase = "idle" | "work" | "rest" | "roundrest" | "done";

export type TimerState = { phase: Phase; remaining: number; set: number; round: number };

export const TIMER_DEFAULTS: TimerConfig = {
  work: 30, rest: 15, sets: 3, rounds: 3, roundRest: 60,
};

/** The state a fresh run starts from. */
export function startState(cfg: TimerConfig): TimerState {
  return { phase: "work", remaining: cfg.work, set: 1, round: 1 };
}

export function idleState(): TimerState {
  return { phase: "idle", remaining: 0, set: 1, round: 1 };
}

/**
 * The gap between two rounds.
 *
 * `roundRest` when it is set, otherwise fall back to `rest`. That fallback is
 * the fix for the 8×40/80 case: with one set per round there is no "between
 * sets" for `rest` to be spent on, so an interval configured as 40s work / 80s
 * rest previously skipped its rest entirely and ran work back-to-back.
 */
export function roundGap(cfg: TimerConfig): number {
  return cfg.roundRest > 0 ? cfg.roundRest : cfg.rest;
}

/**
 * Whether the gap between rounds is really just the athlete's rest.
 *
 * Drives the label only: calling an 80-second break "Round rest" when the round
 * is a single 40-second effort is technically true and completely unhelpful.
 */
export function roundGapIsPlainRest(cfg: TimerConfig): boolean {
  return cfg.sets <= 1 || cfg.roundRest <= 0;
}

/** Advance when the current phase's time runs out. */
export function nextState(s: TimerState, cfg: TimerConfig): TimerState {
  if (s.phase === "work") {
    // More sets left in this round.
    if (s.set < cfg.sets) {
      return cfg.rest > 0
        ? { phase: "rest", remaining: cfg.rest, set: s.set, round: s.round }
        : { phase: "work", remaining: cfg.work, set: s.set + 1, round: s.round };
    }
    // Round finished; another to come.
    if (s.round < cfg.rounds) {
      const gap = roundGap(cfg);
      // A zero gap goes straight into the next round. The previous code forced
      // `Math.max(1, roundRest)`, inventing a 1-second rest phase that made the
      // display flicker through a phantom round-rest on every transition.
      return gap > 0
        ? { phase: "roundrest", remaining: gap, set: cfg.sets, round: s.round }
        : { phase: "work", remaining: cfg.work, set: 1, round: s.round + 1 };
    }
    return { phase: "done", remaining: 0, set: s.set, round: s.round };
  }

  if (s.phase === "rest") {
    return { phase: "work", remaining: cfg.work, set: s.set + 1, round: s.round };
  }

  if (s.phase === "roundrest") {
    return { phase: "work", remaining: cfg.work, set: 1, round: s.round + 1 };
  }

  return s;
}

/** One 1-second tick. Returns the same object when nothing should change. */
export function tick(s: TimerState, cfg: TimerConfig): TimerState {
  if (s.phase === "idle" || s.phase === "done") return s;
  if (s.remaining > 1) return { ...s, remaining: s.remaining - 1 };
  return nextState(s, cfg);
}

/** Rounds fully finished — what the logger records, and what pause must keep. */
export function completedRounds(s: TimerState, cfg: TimerConfig): number {
  if (s.phase === "done") return cfg.rounds;
  if (s.phase === "idle") return 0;
  // Mid-round: the current round isn't finished until its last set's work ends.
  return Math.max(0, s.round - 1);
}

/**
 * Sets fully finished WITHIN THE CURRENT ROUND — a different question from
 * `completedRounds`, and lagged differently on purpose.
 *
 * During an ordinary between-set `rest`, `set` names the set that was just
 * worked (nextState keeps it unchanged going into the rest), so — mirroring
 * `completedRounds` treating a round's own gap as part of the round — that
 * set isn't counted done until the rest ends and the next one's work starts.
 *
 * `roundrest` is different: nextState sets `set` to `cfg.sets` going into
 * it specifically because every set in that round is ALREADY finished —
 * what's left is the gap BETWEEN rounds, not a gap belonging to any one set.
 * So unlike `completedRounds` (which still lags during `roundrest`), this
 * reads the full count there rather than one short.
 */
export function completedSetsInRound(s: TimerState, cfg: TimerConfig): number {
  if (s.phase === "idle") return 0;
  if (s.phase === "done" || s.phase === "roundrest") return cfg.sets;
  // "work" or "rest": the set in progress/just-rested isn't counted until
  // its own work has fully ended and the next set has started.
  return Math.max(0, s.set - 1);
}

/** Clamp a config so a malformed section can't produce a stuck timer. */
export function normaliseConfig(cfg: Partial<TimerConfig>): TimerConfig {
  const merged = { ...TIMER_DEFAULTS, ...cfg };
  return {
    work: Math.max(1, Math.round(merged.work) || TIMER_DEFAULTS.work),
    rest: Math.max(0, Math.round(merged.rest) || 0),
    sets: Math.max(1, Math.round(merged.sets) || 1),
    rounds: Math.max(1, Math.round(merged.rounds) || 1),
    roundRest: Math.max(0, Math.round(merged.roundRest) || 0),
  };
}

/** Seconds of work + between-set rest in one round. */
export function roundDuration(cfg: TimerConfig): number {
  return cfg.sets * cfg.work + (cfg.sets - 1) * cfg.rest;
}

/**
 * Seconds a full run takes, end to end.
 *
 * The gaps are one fewer than the rounds — the timer finishes on the last
 * round's work, it does not rest afterwards.
 */
export function totalDuration(cfg: TimerConfig): number {
  return cfg.rounds * roundDuration(cfg) + (cfg.rounds - 1) * roundGap(cfg);
}

/**
 * Seconds already spent in the run.
 *
 * Derived from the state rather than counted, so it survives a pause, a resume
 * and a config edit between the two. Everything before the current phase is
 * whole; the current phase contributes the part already served.
 */
export function elapsedSeconds(s: TimerState, cfg: TimerConfig): number {
  if (s.phase === "idle") return 0;
  if (s.phase === "done") return totalDuration(cfg);

  const roundLen = roundDuration(cfg);
  const gap = roundGap(cfg);
  // Rounds already finished, each followed by its gap — in `roundrest` the
  // current round is finished too, and the gap is the phase being served.
  const finished = s.round - 1;
  let done = finished * (roundLen + gap);

  if (s.phase === "roundrest") return done + roundLen + (gap - s.remaining);

  // Sets already finished in this round, each with its trailing rest.
  done += (s.set - 1) * (cfg.work + cfg.rest);
  if (s.phase === "rest") return done + cfg.work + (cfg.rest - s.remaining);
  return done + (cfg.work - s.remaining);
}

/** Seconds left until the run finishes. Never negative, even mid-config-edit. */
export function remainingSeconds(s: TimerState, cfg: TimerConfig): number {
  return Math.max(0, totalDuration(cfg) - elapsedSeconds(s, cfg));
}

/** Fraction of the run completed, 0–1. */
export function progressFraction(s: TimerState, cfg: TimerConfig): number {
  const total = totalDuration(cfg);
  if (total <= 0) return s.phase === "done" ? 1 : 0;
  return Math.min(1, Math.max(0, elapsedSeconds(s, cfg) / total));
}

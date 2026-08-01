"use client";

import { useEffect, useRef, useState } from "react";
import { primeAudio, playRestEnd, playRoundEnd } from "@/lib/sound";
import { useWakeLock } from "@/lib/useWakeLock";
import { Button } from "@/components/ds";

export type TimerConfig = {
  work: number; // seconds of work per set
  rest: number; // seconds of rest between sets
  sets: number; // sets per round
  rounds: number; // number of rounds
  roundRest: number; // seconds of rest between rounds
};

type Phase = "idle" | "work" | "rest" | "roundrest" | "done";
type State = { phase: Phase; remaining: number; set: number; round: number };

const DEFAULTS: TimerConfig = { work: 30, rest: 15, sets: 3, rounds: 3, roundRest: 60 };

function fmt(s: number): string {
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, "0")}`;
}

const PHASE_LABEL: Record<Phase, string> = {
  idle: "Ready", work: "WORK", rest: "Rest", roundrest: "Round rest", done: "Done",
};
// Colour carries the phase — this system uses colour where a product would use
// an icon. Moss for go, Ochre for the short rest, Eucalypt for the long one.
const PHASE_COLOR: Record<Phase, string> = {
  idle: "var(--color-text-muted)",
  work: "var(--color-status-success)",
  rest: "var(--color-brand-primary)",
  roundrest: "var(--color-brand-secondary)",
  done: "var(--color-bg-inverse)",
};

/** Compute the next state when the current phase's time runs out. */
function nextState(s: State, cfg: TimerConfig): State {
  if (s.phase === "work") {
    if (s.set < cfg.sets) {
      return cfg.rest > 0
        ? { phase: "rest", remaining: cfg.rest, set: s.set, round: s.round }
        : { phase: "work", remaining: cfg.work, set: s.set + 1, round: s.round };
    }
    // last set of the round done
    if (s.round < cfg.rounds) {
      return { phase: "roundrest", remaining: Math.max(1, cfg.roundRest), set: cfg.sets, round: s.round };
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

function transitionSound(from: Phase, to: Phase) {
  if (to === "roundrest" || (from === "work" && to === "done")) {
    playRoundEnd(); // end of a round
    return;
  }
  if (to === "work") { playRestEnd(); return; } // work start (bell)
  if (from === "work" && to === "rest") { playRestEnd(); return; } // work stop (bell)
}

export default function RoundTimer({ initial, onComplete }: { initial?: Partial<TimerConfig>; onComplete?: () => void }) {
  const [cfg, setCfg] = useState<TimerConfig>({ ...DEFAULTS, ...initial });
  const [st, setSt] = useState<State>({ phase: "idle", remaining: 0, set: 1, round: 1 });
  const [running, setRunning] = useState(false);
  const stRef = useRef(st);
  const cfgRef = useRef(cfg);
  useEffect(() => { stRef.current = st; }, [st]);
  useEffect(() => { cfgRef.current = cfg; }, [cfg]);

  // Don't let the phone sleep while the timer is counting.
  useWakeLock(running);

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      const s = stRef.current;
      if (s.phase === "idle" || s.phase === "done") return;
      if (s.remaining > 1) { setSt({ ...s, remaining: s.remaining - 1 }); return; }
      const next = nextState(s, cfgRef.current);
      transitionSound(s.phase, next.phase);
      setSt(next);
      if (next.phase === "done") { setRunning(false); onComplete?.(); }
    }, 1000);
    return () => clearInterval(id);
  }, [running, onComplete]);

  function start() {
    primeAudio();
    const begin: State = { phase: "work", remaining: cfg.work, set: 1, round: 1 };
    playRestEnd(); // work start bell
    setSt(begin);
    setRunning(true);
  }
  function reset() {
    setRunning(false);
    setSt({ phase: "idle", remaining: 0, set: 1, round: 1 });
  }

  const idle = st.phase === "idle" || st.phase === "done";

  const numField = (label: string, key: keyof TimerConfig, min: number, max: number, step = 5) => (
    <div style={{ flex: "1 1 90px" }}>
      <label style={{ display: "block", fontFamily: "var(--font-mono)", fontSize: "var(--text-meta-size)", letterSpacing: "var(--text-meta-tracking)", color: "var(--color-text-muted)", marginBottom: "var(--space-1)" }}>{label}</label>
      <input type="number" min={min} max={max} step={step} value={cfg[key]} disabled={!idle}
        onChange={(e) => setCfg((c) => ({ ...c, [key]: Math.max(min, Math.min(max, Number(e.target.value) || 0)) }))}
        style={{ width: "100%", padding: "10px 12px", border: "var(--border-default)", borderRadius: "var(--radius-sm)", fontFamily: "var(--font-body)", fontSize: "14px", color: "var(--color-text-primary)", boxSizing: "border-box", background: idle ? "var(--color-bg-page)" : "var(--color-bg-sunken)", outline: "none", transition: "var(--transition-colors)" }} />
    </div>
  );

  return (
    <div style={{ background: "var(--color-bg-page)", border: "var(--border-hairline)", borderRadius: "var(--radius-lg)", boxShadow: "var(--shadow-card)", padding: "var(--space-3)" }}>
      {/* Live display */}
      <div style={{ background: idle ? "var(--color-bg-surface)" : PHASE_COLOR[st.phase], borderRadius: "var(--radius-md)", padding: "var(--gap-section)", textAlign: "center", marginBottom: "14px", transition: "var(--transition-colors)" }}>
        <div style={{ fontFamily: "var(--font-mono)", fontSize: "var(--text-eyebrow-size)", letterSpacing: "var(--text-eyebrow-tracking)", color: idle ? "var(--color-text-muted)" : "var(--color-text-inverse-muted)" }}>
          {PHASE_LABEL[st.phase].toUpperCase()}
        </div>
        <div style={{ fontFamily: "var(--font-display)", fontSize: "60px", fontWeight: 800, letterSpacing: "-1px", fontVariantNumeric: "tabular-nums", color: idle ? "var(--color-text-primary)" : "var(--color-text-inverse)", lineHeight: 1.1 }}>
          {idle ? "00:00" : fmt(st.remaining)}
        </div>
        <div style={{ fontSize: "var(--text-label-size)", color: idle ? "var(--color-text-secondary)" : "var(--color-text-inverse)" }}>
          {idle ? `${cfg.rounds} rounds × ${cfg.sets} sets` : `Round ${st.round}/${cfg.rounds} · Set ${st.set}/${cfg.sets}`}
        </div>
      </div>

      {/* Config */}
      <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-2)", marginBottom: "14px" }}>
        {numField("Work (s)", "work", 5, 3600)}
        {numField("Rest (s)", "rest", 0, 3600)}
        {numField("Sets/round", "sets", 1, 50, 1)}
        {numField("Rounds", "rounds", 1, 50, 1)}
        {numField("Round rest (s)", "roundRest", 0, 3600)}
      </div>

      {/* Controls */}
      <div style={{ display: "flex", gap: "var(--space-2)" }}>
        {!running ? (
          <Button variant="primary" onClick={start} style={{ flex: 1 }}>
            {st.phase === "idle" || st.phase === "done" ? "Start" : "Resume"}
          </Button>
        ) : (
          <Button variant="outline" onClick={() => setRunning(false)} style={{ flex: 1 }}>
            Pause
          </Button>
        )}
        <Button variant="ghost" onClick={reset}>Reset</Button>
      </div>
    </div>
  );
}

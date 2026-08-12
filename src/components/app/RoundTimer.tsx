"use client";

import { useEffect, useRef, useState } from "react";
import { primeAudio, playRestEnd, playRestStart, playRoundEnd } from "@/lib/sound";
import { useWakeLock } from "@/lib/useWakeLock";
import { Button } from "@/components/ds";
import {
  idleState,
  nextState,
  normaliseConfig,
  roundGapIsPlainRest,
  startState,
  type Phase,
  type TimerConfig,
  type TimerState,
} from "@/lib/workout/interval-timer";

export type { TimerConfig };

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

function transitionSound(from: Phase, to: Phase) {
  if (to === "roundrest" || (from === "work" && to === "done")) { playRoundEnd(); return; }
  if (to === "work") { playRestEnd(); return; }
  if (from === "work" && to === "rest") { playRestStart(); return; }
}

export default function RoundTimer({ initial, onComplete }: { initial?: Partial<TimerConfig>; onComplete?: () => void }) {
  const [cfg, setCfg] = useState<TimerConfig>(() => normaliseConfig(initial ?? {}));
  const [st, setSt] = useState<TimerState>(idleState);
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

  /**
   * Start a fresh run, or resume a paused one.
   *
   * These used to be the same path: the button read "Resume" mid-run but called
   * the same code as "Start", throwing away every completed round. Pausing now
   * only stops the tick — the state is left exactly where it was.
   */
  function startOrResume() {
    primeAudio(); // a tap, so this is where audio gets unlocked
    if (st.phase === "idle" || st.phase === "done") {
      playRestEnd();
      setSt(startState(cfg));
    }
    setRunning(true);
  }
  function reset() {
    setRunning(false);
    setSt(idleState());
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
          {(st.phase === "roundrest" && roundGapIsPlainRest(cfg) ? "Rest" : PHASE_LABEL[st.phase]).toUpperCase()}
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
          <Button variant="primary" onClick={startOrResume} style={{ flex: 1 }}>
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

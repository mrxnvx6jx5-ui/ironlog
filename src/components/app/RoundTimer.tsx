"use client";

import { useEffect, useRef, useState } from "react";
import { primeAudio, playRestEnd, playRoundEnd } from "@/lib/sound";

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
const PHASE_COLOR: Record<Phase, string> = {
  idle: "#6b7280", work: "#16a34a", rest: "#F28500", roundrest: "#4169E1", done: "#111827",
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
  const totalSecs = cfg.rounds * (cfg.sets * cfg.work + Math.max(0, cfg.sets - 1) * cfg.rest) + Math.max(0, cfg.rounds - 1) * cfg.roundRest;

  const numField = (label: string, key: keyof TimerConfig, min: number, max: number, step = 5) => (
    <div style={{ flex: "1 1 90px" }}>
      <label style={{ display: "block", fontSize: "11px", color: "#6b7280", marginBottom: "4px" }}>{label}</label>
      <input type="number" min={min} max={max} step={step} value={cfg[key]} disabled={!idle}
        onChange={(e) => setCfg((c) => ({ ...c, [key]: Math.max(min, Math.min(max, Number(e.target.value) || 0)) }))}
        style={{ width: "100%", padding: "8px 10px", border: "1px solid #d1d5db", borderRadius: "8px", fontSize: "14px", boxSizing: "border-box", background: idle ? "#fff" : "#f3f4f6" }} />
    </div>
  );

  return (
    <div style={{ background: "#fff", border: "1px solid #e5e7eb", borderRadius: "12px", padding: "16px" }}>
      {/* Live display */}
      <div style={{ background: idle ? "#f9fafb" : PHASE_COLOR[st.phase], borderRadius: "10px", padding: "20px", textAlign: "center", marginBottom: "14px", transition: "background 0.2s" }}>
        <div style={{ fontSize: "12px", fontWeight: 700, letterSpacing: "0.08em", color: idle ? "#9ca3af" : "rgba(255,255,255,0.85)" }}>
          {PHASE_LABEL[st.phase].toUpperCase()}
        </div>
        <div style={{ fontSize: "52px", fontWeight: 800, fontVariantNumeric: "tabular-nums", color: idle ? "#111827" : "#fff", lineHeight: 1.1 }}>
          {idle ? fmt(totalSecs) : fmt(st.remaining)}
        </div>
        <div style={{ fontSize: "13px", color: idle ? "#6b7280" : "rgba(255,255,255,0.9)" }}>
          {idle ? `${cfg.rounds} rounds × ${cfg.sets} sets` : `Round ${st.round}/${cfg.rounds} · Set ${st.set}/${cfg.sets}`}
        </div>
      </div>

      {/* Config */}
      <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginBottom: "14px" }}>
        {numField("Work (s)", "work", 5, 3600)}
        {numField("Rest (s)", "rest", 0, 3600)}
        {numField("Sets/round", "sets", 1, 50, 1)}
        {numField("Rounds", "rounds", 1, 50, 1)}
        {numField("Round rest (s)", "roundRest", 0, 3600)}
      </div>

      {/* Controls */}
      <div style={{ display: "flex", gap: "8px" }}>
        {!running ? (
          <button onClick={start} style={{ flex: 1, padding: "14px", background: "#F28500", color: "#fff", border: "none", borderRadius: "8px", fontSize: "15px", fontWeight: 700, cursor: "pointer" }}>
            {st.phase === "idle" || st.phase === "done" ? "Start" : "Resume"}
          </button>
        ) : (
          <button onClick={() => setRunning(false)} style={{ flex: 1, padding: "14px", background: "#111827", color: "#fff", border: "none", borderRadius: "8px", fontSize: "15px", fontWeight: 700, cursor: "pointer" }}>
            Pause
          </button>
        )}
        <button onClick={reset} style={{ padding: "14px 18px", background: "transparent", color: "#6b7280", border: "1px solid #d1d5db", borderRadius: "8px", fontSize: "14px", fontWeight: 600, cursor: "pointer" }}>
          Reset
        </button>
      </div>
    </div>
  );
}

"use client";

import { useEffect, useState } from "react";
import { primeAudio, playRoundEnd } from "@/lib/sound";
import { useWakeLock } from "@/lib/useWakeLock";

function fmt(s: number): string {
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * AMRAP countdown from a fixed time cap, with its own start/pause/reset —
 * independent of the session duration timer. Chimes at zero.
 */
export default function AmrapTimer({ seconds, onComplete }: { seconds: number; onComplete?: () => void }) {
  const cap = Math.max(0, seconds);
  const [remaining, setRemaining] = useState(cap);
  const [running, setRunning] = useState(false);

  useEffect(() => { setRemaining(cap); }, [cap]);

  // Don't let the phone sleep while the AMRAP clock is running.
  useWakeLock(running);

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      setRemaining((r) => {
        if (r <= 1) {
          playRoundEnd();
          setRunning(false);
          onComplete?.(); // time's up → mark the section complete
          return 0;
        }
        return r - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [running, onComplete]);

  const done = remaining === 0;
  return (
    <div style={{ background: done ? "#16a34a" : "#111827", color: "#fff", borderRadius: "10px", padding: "16px", textAlign: "center", marginBottom: "10px", transition: "background 0.2s" }}>
      <div style={{ fontSize: "11px", letterSpacing: "0.08em", color: "rgba(255,255,255,0.75)", fontWeight: 700 }}>{done ? "TIME!" : "AMRAP TIME REMAINING"}</div>
      <div style={{ fontSize: "44px", fontWeight: 800, fontVariantNumeric: "tabular-nums", lineHeight: 1.1 }}>{fmt(remaining)}</div>
      <div style={{ display: "flex", gap: "8px", justifyContent: "center", marginTop: "10px" }}>
        {!running ? (
          <button onClick={() => { primeAudio(); if (remaining === 0) setRemaining(cap); setRunning(true); }}
            style={{ padding: "10px 22px", background: "#F28500", color: "#fff", border: "none", borderRadius: "8px", fontSize: "14px", fontWeight: 700, cursor: "pointer" }}>
            {remaining === 0 ? "Restart" : remaining === cap ? "Start" : "Resume"}
          </button>
        ) : (
          <button onClick={() => setRunning(false)}
            style={{ padding: "10px 22px", background: "transparent", color: "#fff", border: "1px solid rgba(255,255,255,0.4)", borderRadius: "8px", fontSize: "14px", fontWeight: 700, cursor: "pointer" }}>
            Pause
          </button>
        )}
        <button onClick={() => { setRunning(false); setRemaining(cap); }}
          style={{ padding: "10px 16px", background: "transparent", color: "rgba(255,255,255,0.8)", border: "1px solid rgba(255,255,255,0.3)", borderRadius: "8px", fontSize: "13px", fontWeight: 600, cursor: "pointer" }}>
          Reset
        </button>
      </div>
    </div>
  );
}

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
    <div
      style={{
        // Ironbark ground as a section treatment; Moss when the cap is reached.
        background: done ? "var(--color-status-success)" : "var(--color-bg-inverse)",
        color: "var(--color-text-inverse)",
        borderRadius: "var(--radius-md)",
        padding: "var(--space-3)",
        textAlign: "center",
        marginBottom: "var(--gap-inline)",
        transition: "var(--transition-colors)",
      }}
    >
      <div
        style={{
          fontFamily: "var(--font-mono)",
          fontSize: "var(--text-meta-size)",
          letterSpacing: "var(--text-meta-tracking)",
          color: "var(--color-text-inverse-muted)",
        }}
      >
        {done ? "TIME" : "AMRAP TIME REMAINING"}
      </div>
      <div
        style={{
          fontFamily: "var(--font-display)",
          fontSize: "52px",
          fontWeight: 800,
          fontVariantNumeric: "tabular-nums",
          lineHeight: 1.1,
          letterSpacing: "-1px",
        }}
      >
        {fmt(remaining)}
      </div>
      <div style={{ display: "flex", gap: "var(--space-2)", justifyContent: "center", marginTop: "var(--gap-inline)" }}>
        {!running ? (
          <button
            type="button"
            onClick={() => { primeAudio(); if (remaining === 0) setRemaining(cap); setRunning(true); }}
            style={onDarkSolid}
          >
            {remaining === 0 ? "Restart" : remaining === cap ? "Start" : "Resume"}
          </button>
        ) : (
          <button type="button" onClick={() => setRunning(false)} style={onDarkOutline}>
            Pause
          </button>
        )}
        <button
          type="button"
          onClick={() => { setRunning(false); setRemaining(cap); }}
          style={{ ...onDarkOutline, padding: "10px 16px", fontSize: "var(--text-label-size)" }}
        >
          Reset
        </button>
      </div>
    </div>
  );
}

/* Buttons on an Ironbark panel. The shared <Button> assumes a light ground, so
   these keep the same recipe (12px radius, press lip, 600 weight) against dark. */
const onDarkSolid: React.CSSProperties = {
  padding: "10px 22px",
  background: "var(--color-brand-primary)",
  color: "var(--color-text-on-primary)",
  border: "none",
  borderRadius: "var(--radius-md)",
  boxShadow: "var(--shadow-press)",
  fontFamily: "var(--font-body)",
  fontSize: "14px",
  fontWeight: 600,
  cursor: "pointer",
  transition: "var(--transition-colors)",
};

const onDarkOutline: React.CSSProperties = {
  padding: "10px 22px",
  background: "transparent",
  color: "var(--color-text-inverse)",
  border: "1.5px solid var(--color-wash-inverse)",
  borderRadius: "var(--radius-md)",
  fontFamily: "var(--font-body)",
  fontSize: "14px",
  fontWeight: 600,
  cursor: "pointer",
  transition: "var(--transition-colors)",
};

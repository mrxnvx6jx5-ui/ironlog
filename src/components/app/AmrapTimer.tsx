"use client";

import { useEffect, useState } from "react";
import { primeAudio, playRoundEnd } from "@/lib/sound";
import { useWakeLock } from "@/lib/useWakeLock";
import { useCompactLandscape } from "@/lib/useCompactLandscape";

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

  // Phone held sideways: the clock and its controls sit on one line instead of
  // three, so the rounds counter underneath stays on screen with them.
  const compact = useCompactLandscape();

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
        padding: compact ? "var(--space-2) var(--space-3)" : "var(--space-3)",
        textAlign: compact ? "left" : "center",
        marginBottom: "var(--gap-inline)",
        transition: "var(--transition-colors)",
        ...(compact
          ? { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "var(--space-3)", flexWrap: "wrap" }
          : null),
      }}
    >
      <div style={compact ? { minWidth: 0 } : undefined}>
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
            fontSize: compact ? "36px" : "52px",
            fontWeight: 800,
            fontVariantNumeric: "tabular-nums",
            lineHeight: 1.1,
            letterSpacing: "-1px",
          }}
        >
          {fmt(remaining)}
        </div>
      </div>
      <div style={{ display: "flex", gap: "var(--space-2)", justifyContent: "center", marginTop: compact ? 0 : "var(--gap-inline)" }}>
        {!running ? (
          <button
            type="button"
            onClick={() => { primeAudio(); if (remaining === 0) setRemaining(cap); setRunning(true); }}
            style={compact ? { ...onDarkSolid, padding: "8px 18px" } : onDarkSolid}
          >
            {remaining === 0 ? "Restart" : remaining === cap ? "Start" : "Resume"}
          </button>
        ) : (
          <button type="button" onClick={() => setRunning(false)} style={compact ? { ...onDarkOutline, padding: "8px 18px" } : onDarkOutline}>
            Pause
          </button>
        )}
        <button
          type="button"
          onClick={() => { setRunning(false); setRemaining(cap); }}
          style={{ ...onDarkOutline, padding: compact ? "8px 14px" : "10px 16px", fontSize: "var(--text-label-size)" }}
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

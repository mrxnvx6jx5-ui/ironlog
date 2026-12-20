"use client";

import { useEffect, useState } from "react";
import { primeAudio, playRoundEnd } from "@/lib/sound";
import { useWakeLock } from "@/lib/useWakeLock";
import { useCompactLandscape } from "@/lib/useCompactLandscape";

function fmt(s: number): string {
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, "0")}`;
}

// The cap can be nudged away from the program's prescribed value (an AMRAP
// finisher is the one section where "as programmed" is routinely wrong for
// the day — less time left, or the athlete wants to push longer). Bounded to
// a sane range: never below a minute, never past the 2-hour ceiling the
// generation and freestyle schemas already enforce for timeCapSeconds.
const MIN_CAP_SECONDS = 60;
const MAX_CAP_SECONDS = 7200;
const STEP_SECONDS = 60;

/**
 * AMRAP countdown from a fixed time cap, with its own start/pause/reset —
 * independent of the session duration timer. Chimes at zero.
 *
 * The cap starts at the program's `timeCapSeconds` but can be adjusted a
 * minute at a time with the +/- controls below the clock — while idle (to
 * correct the prescribed time before starting) or mid-run (to extend or cut
 * short the round in progress, which shifts `remaining` by the same amount
 * rather than snapping it back to the full new cap).
 */
export default function AmrapTimer({ seconds, onComplete }: { seconds: number; onComplete?: () => void }) {
  const programCap = Math.max(0, seconds);
  const [cap, setCap] = useState(programCap);
  const [remaining, setRemaining] = useState(programCap);
  const [running, setRunning] = useState(false);

  // A different AMRAP section (new exercise, or a fresh session) replaces
  // whatever adjustment was in place — the nudge belongs to that one round,
  // not to every AMRAP this component ever shows.
  useEffect(() => {
    setCap(programCap);
    setRemaining(programCap);
    setRunning(false);
  }, [programCap]);

  function adjustMinutes(deltaMinutes: number) {
    const deltaSeconds = deltaMinutes * STEP_SECONDS;
    setCap((c) => {
      const next = Math.min(MAX_CAP_SECONDS, Math.max(MIN_CAP_SECONDS, c + deltaSeconds));
      const applied = next - c;
      // Idle (remaining still equals the untouched cap): keep the clock
      // showing the full cap. Mid-run or paused: shift by what was actually
      // applied (it can be less than a full minute at the floor/ceiling).
      setRemaining((r) => Math.max(0, Math.min(next, r + applied)));
      return next;
    });
  }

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
        {/* Nudge the cap away from what the program prescribed, a minute at a
            time. Shown whenever the section isn't finished — adjusting makes
            just as much sense mid-round (extend or cut short) as before the
            first start. */}
        {!done && (
          <div style={{ display: "flex", alignItems: "center", gap: "var(--space-1)", marginTop: "4px" }}>
            <button
              type="button"
              onClick={() => adjustMinutes(-1)}
              disabled={cap <= MIN_CAP_SECONDS}
              aria-label="Decrease AMRAP time by 1 minute"
              title="Decrease AMRAP time by 1 minute"
              style={cap <= MIN_CAP_SECONDS ? stepButtonDisabled : stepButton}
            >
              −1m
            </button>
            <span
              style={{
                fontFamily: "var(--font-mono)",
                fontSize: "var(--text-meta-size)",
                letterSpacing: "var(--text-meta-tracking)",
                color: "var(--color-text-inverse-muted)",
                minWidth: compact ? "auto" : "70px",
              }}
            >
              {fmt(cap)} cap
            </span>
            <button
              type="button"
              onClick={() => adjustMinutes(1)}
              disabled={cap >= MAX_CAP_SECONDS}
              aria-label="Increase AMRAP time by 1 minute"
              title="Increase AMRAP time by 1 minute"
              style={cap >= MAX_CAP_SECONDS ? stepButtonDisabled : stepButton}
            >
              +1m
            </button>
          </div>
        )}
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

/** The two small +1m/-1m cap-adjust buttons, sized for a thumb, not a column. */
const stepButton: React.CSSProperties = {
  ...onDarkOutline,
  padding: "4px 10px",
  fontSize: "var(--text-label-size)",
  fontFamily: "var(--font-mono)",
};
const stepButtonDisabled: React.CSSProperties = {
  ...stepButton,
  color: "var(--color-text-inverse-muted)",
  borderColor: "var(--color-wash-inverse)",
  opacity: 0.5,
  cursor: "default",
};

"use client";
import { useEffect, useRef, useState } from "react";
import { formatDuration } from "@/lib/workout/duration";
import { primeAudio, playRestEnd, playRestStart } from "@/lib/sound";

/**
 * The clock for one set of a held movement.
 *
 * A plank set isn't typed in, it's counted down — so the reps box is replaced
 * by this. It runs one set at a time, reports how long was actually held, and
 * that number is what gets logged.
 *
 * Held, not prescribed, is the important part. Stopping a 45-second plank at 31
 * seconds records 31: the whole reason to give timed work its own field is to
 * know what the athlete actually did, and writing the target back regardless
 * would throw that away on exactly the sets where it matters.
 *
 * Ticks off a wall-clock deadline rather than decrementing a counter, because a
 * phone that sleeps mid-set stops firing intervals — counting ticks would have
 * a backgrounded 60-second hold come back reading 48.
 */
export type SetTimerProps = {
  /** Prescribed seconds for this set. */
  target: number;
  /** Seconds already recorded, shown when the clock isn't running. */
  recorded?: number | null;
  disabled?: boolean;
  /** Fires with the seconds actually held, on finish or on an early stop. */
  onStop: (heldSeconds: number, completed: boolean) => void;
  /** Compact label for screen readers, e.g. "set 2 of Plank". */
  label: string;
};

export default function SetTimer({ target, recorded, disabled, onStop, label }: SetTimerProps) {
  const [remaining, setRemaining] = useState<number | null>(null);
  const deadlineRef = useRef<number | null>(null);
  // Held in a ref so the interval below doesn't need to be torn down and
  // rebuilt every time the parent re-renders with a new closure — restarting
  // the interval mid-set is how a countdown loses a second.
  const onStopRef = useRef(onStop);
  useEffect(() => { onStopRef.current = onStop; }, [onStop]);

  const running = remaining !== null;

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      const deadline = deadlineRef.current;
      if (deadline === null) return;
      const left = Math.ceil((deadline - Date.now()) / 1000);
      if (left <= 0) {
        deadlineRef.current = null;
        setRemaining(null);
        playRestEnd();
        onStopRef.current(target, true);
      } else {
        setRemaining(left);
      }
    }, 200); // sub-second so the display never visibly skips a number
    return () => clearInterval(id);
  }, [running, target]);

  function start() {
    if (disabled) return;
    primeAudio();
    playRestStart();
    deadlineRef.current = Date.now() + target * 1000;
    setRemaining(target);
  }

  function stopEarly() {
    const left = remaining ?? 0;
    deadlineRef.current = null;
    setRemaining(null);
    // Everything not left on the clock is what they held.
    onStopRef.current(Math.max(0, target - left), false);
  }

  const shown = running ? remaining! : (recorded ?? target);

  return (
    <div style={{ display: "flex", alignItems: "center", gap: "4px", minWidth: 0 }}>
      <button
        type="button"
        onClick={running ? stopEarly : start}
        disabled={disabled}
        aria-label={running ? `Stop timer, ${label}` : `Start ${formatDuration(target)} timer, ${label}`}
        title={running ? "Stop and record what you held" : "Start the clock for this set"}
        style={{
          flex: 1,
          minWidth: 0,
          background: running ? "var(--color-brand-primary)" : "var(--color-bg-page)",
          color: running ? "var(--color-text-on-primary)" : "var(--color-text-primary)",
          border: running ? "1px solid var(--color-brand-primary)" : "var(--border-default)",
          borderRadius: "6px",
          fontFamily: "var(--font-mono)",
          fontSize: "var(--text-body-sm-size)",
          fontVariantNumeric: "tabular-nums",
          fontWeight: 700,
          padding: "9px 6px",
          cursor: disabled ? "not-allowed" : "pointer",
          opacity: disabled ? 0.5 : 1,
          transition: "var(--transition-colors)",
        }}
      >
        {running ? formatDuration(shown) : `▶ ${formatDuration(shown)}`}
      </button>
    </div>
  );
}

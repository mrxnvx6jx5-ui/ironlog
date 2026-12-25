"use client";

import { useEffect, useLayoutEffect, useRef, type CSSProperties } from "react";
import { Button } from "@/components/ds";

/**
 * The one fixed bar at the foot of a workout in progress.
 * docs/ui-refactor.md, "During a workout":
 *
 *   One bottom bar, respecting the safe area. While resting it shows the
 *   countdown, minus 15, plus 15 and Skip. Otherwise it shows the next
 *   useful action, such as Next section or End workout.
 *
 * Before this, the rest countdown was its own fixed bar (problem #6: no
 * safe-area inset, page clearance hardcoded at 110px/76px) and "Next
 * section"/"End workout" sat at the end of the scrollable content (problem
 * #7: out of thumb reach until the whole section was scrolled past). One bar
 * now does both jobs, never both at once — resting always wins, since it's
 * the thing to act on mid-set.
 *
 * `onHeightChange` reports the bar's real rendered height (safe-area inset
 * included, since that's padding on this element) so the page can clear
 * exactly that much rather than a guessed constant. `hidden` is how the page
 * keeps this from covering a focused input when the keyboard is open — it
 * un-mounts rather than just hiding, which is also why height goes to 0
 * while it's true.
 */
type Props =
  | { mode: "rest"; compact: boolean; remainingLabel: string; onAdjust: (deltaSeconds: number) => void; onSkip: () => void; hidden?: boolean; onHeightChange: (px: number) => void }
  | { mode: "next"; label: string; onAction: () => void; disabled?: boolean; hidden?: boolean; onHeightChange: (px: number) => void }
  | { mode: "none"; hidden?: boolean; onHeightChange: (px: number) => void };

export default function WorkoutBottomBar(props: Props) {
  const ref = useRef<HTMLDivElement | null>(null);
  const rendered = props.mode !== "none" && !props.hidden;

  useLayoutEffect(() => {
    if (!rendered) { props.onHeightChange(0); return; }
    const el = ref.current;
    if (!el) return;
    const report = () => props.onHeightChange(el.offsetHeight);
    report();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(report);
    observer.observe(el);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- onHeightChange is a fresh closure each render; re-running on it would refire the observer setup for no reason.
  }, [rendered, props.mode]);

  // Nothing left to clear once this unmounts for good.
  useEffect(() => () => props.onHeightChange(0), []); // eslint-disable-line react-hooks/exhaustive-deps

  if (!rendered) return null;

  return (
    <div
      ref={ref}
      style={{
        position: "fixed", bottom: 0, left: 0, right: 0,
        background: "var(--color-bg-inverse)", color: "var(--color-text-inverse)",
        padding: `${props.mode === "rest" && props.compact ? "8px" : "14px"} var(--space-4)`,
        paddingBottom: `max(${props.mode === "rest" && props.compact ? "8px" : "14px"}, env(safe-area-inset-bottom))`,
        boxShadow: "var(--shadow-md)", zIndex: 20,
      }}
    >
      <div style={{ maxWidth: props.mode === "rest" && props.compact ? "820px" : "640px", margin: "0 auto" }}>
        {props.mode === "rest" ? (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px" }}>
            <div style={props.compact ? { display: "flex", alignItems: "baseline", gap: "var(--space-2)" } : undefined}>
              <div style={{ fontFamily: "var(--font-mono)", fontSize: "var(--text-meta-size)", letterSpacing: "var(--text-meta-tracking)", color: "var(--color-text-inverse-muted)" }}>REST</div>
              <div style={{ fontFamily: "var(--font-display)", fontSize: props.compact ? "26px" : "32px", fontWeight: 700, fontVariantNumeric: "tabular-nums", lineHeight: 1.1 }}>{props.remainingLabel}</div>
            </div>
            <div style={{ display: "flex", gap: "8px" }}>
              <button type="button" onClick={() => props.onAdjust(-15)} style={restBtn(props.compact)}>−15s</button>
              <button type="button" onClick={() => props.onAdjust(15)} style={restBtn(props.compact)}>+15s</button>
              <button type="button" onClick={props.onSkip} style={{ ...restBtn(props.compact), background: "var(--color-brand-primary)", border: "1px solid var(--color-brand-primary)", color: "var(--color-text-on-primary)" }}>Skip</button>
            </div>
          </div>
        ) : (
          <Button variant="primary" size="lg" fullWidth onClick={props.onAction} disabled={props.disabled}>
            {props.label}
          </Button>
        )}
      </div>
    </div>
  );
}

// Rest-bar controls: at least 48px tall (problem #4's touch-target rule
// applies here too), sideways they lose only the vertical padding, not the
// hit area.
const restBtn = (compact: boolean): CSSProperties => ({
  background: "transparent", border: "1.5px solid var(--color-wash-inverse)", borderRadius: "var(--radius-md)",
  color: "var(--color-text-inverse)", fontFamily: "var(--font-body)", fontSize: "var(--text-label-size)",
  fontWeight: 600, padding: compact ? "7px 14px" : "10px 14px", minHeight: "48px", cursor: "pointer",
  transition: "var(--transition-colors)",
});

import type { CSSProperties } from "react";

/**
 * Shared styles for the workout logger's set row, exercise card header and
 * bottom bar (docs/ui-refactor.md Step 2).
 *
 * `cellInput` and `tickBtn` used to be duplicated verbatim inline, once per
 * renderer (the single-exercise card, the superset block, the AMRAP round
 * editor) — exported from here instead, so the 16px/48px fixes apply
 * everywhere a set gets typed into or ticked, not just wherever was edited
 * most recently.
 */

/** Reps, load, distance and the AMRAP round editor all type into this.
 *  16px: the size floor that stops iOS Safari zooming on focus (problem #1,
 *  #14 — #14 was the shared ds/Input, this is the logger's own raw inputs). */
export const cellInput: CSSProperties = {
  background: "var(--color-bg-page)",
  border: "var(--border-default)",
  borderRadius: "6px",
  color: "var(--color-text-primary)",
  fontFamily: "var(--font-body)",
  fontSize: "16px",
  padding: "9px 10px",
  outline: "none",
  width: "100%",
  textAlign: "center",
  boxSizing: "border-box",
  transition: "var(--transition-colors)",
};

/** The set tick. Ochre fill when done — the glyph, not just the colour, is
 *  what marks a set complete. Always a 48px hit area (problem #3/#4's touch
 *  target rule) regardless of how big it's drawn. */
export const tickBtn = (done: boolean, size = 48): CSSProperties => ({
  background: done ? "var(--color-brand-primary)" : "transparent",
  border: "1px solid " + (done ? "var(--color-brand-primary)" : "var(--color-border-strong)"),
  borderRadius: "6px",
  width: `${size}px`,
  height: `${size}px`,
  minWidth: "48px",
  minHeight: "48px",
  cursor: "pointer",
  fontSize: "16px",
  color: done ? "var(--color-text-on-primary)" : "transparent",
  transition: "var(--transition-colors)",
});

/** Rest/time/distance/rounds steppers. 48x48 (problem #4 — these were 26px,
 *  30px for the rounds-completed counter). */
export const stepBtn: CSSProperties = {
  background: "var(--color-bg-page)",
  border: "var(--border-default)",
  borderRadius: "6px",
  color: "var(--color-text-secondary)",
  width: "48px",
  height: "48px",
  minWidth: "48px",
  minHeight: "48px",
  fontSize: "18px",
  lineHeight: 1,
  cursor: "pointer",
  padding: 0,
  transition: "var(--transition-colors)",
  flexShrink: 0,
};

/** A removed set's replacement affordance, shown below its row once "Edit
 *  sets" is on — deliberately not in the row, and not next to the tick
 *  (problem #3). Full-width and 48px tall: it's the only control in its own
 *  row, so there's no reason for it to be any smaller. */
export const removeSetRowBtn: CSSProperties = {
  display: "block",
  width: "100%",
  minHeight: "48px",
  marginBottom: "8px",
  background: "transparent",
  border: "1px dashed var(--color-status-danger)",
  borderRadius: "6px",
  color: "var(--color-status-danger)",
  fontFamily: "var(--font-body)",
  fontSize: "var(--text-label-size)",
  fontWeight: 600,
  cursor: "pointer",
  transition: "var(--transition-colors)",
};

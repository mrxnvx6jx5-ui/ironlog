import type React from "react";

/**
 * Shared text treatments from the RI Digital type scale.
 *
 * These were being re-declared in nearly every page (`eyebrow` in nine files,
 * `muted` in six), which meant a change to the scale had to be made nine times
 * and inevitably drifted. Import them instead.
 *
 * Spread them to vary: `{ ...eyebrow, color: "var(--color-brand-accent)" }`.
 */

/** Space Mono 11px, wide tracking. Metadata lines and small labels. */
export const eyebrow: React.CSSProperties = {
  fontFamily: "var(--font-mono)",
  fontSize: "var(--text-meta-size)",
  letterSpacing: "var(--text-meta-tracking)",
  color: "var(--color-text-muted)",
};

/** Space Mono 12px, widest tracking. Section eyebrows above a heading. */
export const sectionEyebrow: React.CSSProperties = {
  ...eyebrow,
  fontSize: "var(--text-eyebrow-size)",
  letterSpacing: "var(--text-eyebrow-tracking)",
};

/** Space Mono 10px uppercase. Column headers and dense table labels. */
export const micro: React.CSSProperties = {
  fontFamily: "var(--font-mono)",
  fontSize: "var(--text-micro-size)",
  letterSpacing: "var(--text-micro-tracking)",
  color: "var(--color-text-muted)",
  textTransform: "uppercase",
};

/** Body copy at the muted weight — empty states, secondary notes. */
export const muted: React.CSSProperties = {
  color: "var(--color-text-muted)",
  fontSize: "var(--text-body-sm-size)",
};

/** Rokkitt heading, sized to its role. Page titles use `h1`, cards use 22px. */
export const pageTitle: React.CSSProperties = {
  fontFamily: "var(--font-display)",
  fontSize: "var(--text-h1-size)",
  fontWeight: "var(--text-h1-weight)" as React.CSSProperties["fontWeight"],
  lineHeight: "var(--text-h1-line)",
  color: "var(--color-text-primary)",
};

/** The bar title used in page headers, smaller than a page title. */
export const barTitle: React.CSSProperties = {
  fontFamily: "var(--font-display)",
  fontSize: "var(--text-h3-size)",
  fontWeight: 700,
  color: "var(--color-text-primary)",
  margin: 0,
};

/** Card and section heading — Rokkitt 700/22px. */
export const cardTitle: React.CSSProperties = {
  fontFamily: "var(--font-display)",
  fontSize: "22px",
  fontWeight: 700,
  color: "var(--color-text-primary)",
};

/** Block label above a dense input — Space Mono 10px uppercase. */
export const microLabel: React.CSSProperties = {
  ...micro,
  display: "block",
  marginBottom: "var(--space-1)",
};

/** The standard bordered text input.
 *  #14: 16px, not 15px — iOS Safari zooms the page on focus under 16px, and
 *  this object is applied directly to real <input>s outside the Input
 *  component (PreferenceFields' age/bodyweight fields, programs/manage,
 *  freestyle), not just read through it. */
export const field: React.CSSProperties = {
  width: "100%",
  padding: "12px 14px",
  border: "var(--border-default)",
  borderRadius: "var(--radius-sm)",
  fontFamily: "var(--font-body)",
  fontSize: "16px",
  color: "var(--color-text-primary)",
  background: "var(--color-bg-page)",
  boxSizing: "border-box",
  outline: "none",
  transition: "var(--transition-colors)",
};

/** A compact variant of `field` for dense grids. Padding only — an input's
 *  font floor doesn't relax just because the grid is dense (unused today,
 *  kept correct for whenever it is). */
export const fieldSmall: React.CSSProperties = {
  ...field,
  padding: "8px 10px",
};

/** Multi-line variant of `field`. */
export const textarea: React.CSSProperties = {
  ...field,
  minHeight: "70px",
  resize: "vertical",
};

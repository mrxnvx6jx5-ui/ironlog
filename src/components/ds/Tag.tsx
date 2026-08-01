import React from "react";

/* RI Digital — Tag.
   Ported from components/core/Tag.jsx. Colour does the work an icon would in
   this system, so tone is meaningful rather than decorative.

   `success` and `danger` are IronLog additions drawing from --color-status-*;
   the five brand tones are unchanged from RI v1.0. */

export type TagTone =
  | "eucalypt"
  | "ochre"
  | "gumleaf"
  | "sunburn"
  | "neutral"
  | "success"
  | "danger";
export type TagSize = "sm" | "md";

const tones: Record<TagTone, React.CSSProperties> = {
  eucalypt: { background: "var(--eucalypt)", color: "var(--sand-50)" },
  ochre: { background: "var(--ochre)", color: "var(--bark-950)" },
  gumleaf: { background: "var(--gumleaf)", color: "var(--sand-50)" },
  sunburn: { background: "var(--sunburn)", color: "var(--sand-50)" },
  neutral: {
    background: "var(--color-bg-surface)",
    color: "var(--color-text-secondary)",
    border: "1px solid var(--color-border-strong)",
  },
  success: {
    background: "var(--color-status-success)",
    color: "var(--color-status-success-on)",
  },
  danger: {
    background: "var(--color-status-danger)",
    color: "var(--color-status-danger-on)",
  },
};

const pads: Record<TagSize, React.CSSProperties> = {
  sm: { fontSize: "11px", padding: "5px 12px" },
  md: { fontSize: "12px", padding: "6px 14px" },
};

export type TagProps = React.HTMLAttributes<HTMLSpanElement> & {
  tone?: TagTone;
  size?: TagSize;
};

export function Tag({
  tone = "neutral",
  size = "md",
  children,
  style,
  ...rest
}: TagProps) {
  return (
    <span
      style={{
        fontFamily: "var(--font-body)",
        fontWeight: 600,
        borderRadius: "var(--radius-full)",
        display: "inline-flex",
        alignItems: "center",
        whiteSpace: "nowrap",
        ...pads[size],
        ...tones[tone],
        ...style,
      }}
      {...rest}
    >
      {children}
    </span>
  );
}

import React from "react";

/* IronLog composition, not an RI Digital component — the brand guide defines
   no alert or banner. Built only from documented tokens: a low-alpha wash over
   a solid ground, a hairline in the same hue, and the mono eyebrow the system
   uses where a product would reach for an icon. */

export type NoticeTone = "danger" | "success" | "info";

const tones: Record<
  NoticeTone,
  { bg: string; border: string; fg: string; label: string }
> = {
  danger: {
    bg: "var(--color-status-danger-wash)",
    border: "var(--color-status-danger)",
    fg: "var(--color-status-danger)",
    label: "PROBLEM",
  },
  success: {
    bg: "var(--color-status-success-wash)",
    border: "var(--color-status-success)",
    fg: "var(--color-status-success)",
    label: "DONE",
  },
  info: {
    bg: "var(--color-wash-accent)",
    border: "var(--color-brand-accent)",
    fg: "var(--color-brand-accent)",
    label: "NOTE",
  },
};

export type NoticeProps = React.HTMLAttributes<HTMLDivElement> & {
  tone?: NoticeTone;
  /** Overrides the default mono eyebrow. Pass null to drop it. */
  label?: string | null;
};

export default function Notice({
  tone = "danger",
  label,
  children,
  style,
  ...rest
}: NoticeProps) {
  const t = tones[tone];
  const eyebrow = label === undefined ? t.label : label;
  return (
    <div
      role={tone === "danger" ? "alert" : undefined}
      style={{
        background: t.bg,
        border: `1px solid ${t.border}`,
        borderRadius: "var(--radius-sm)",
        padding: "12px 14px",
        color: t.fg,
        fontFamily: "var(--font-body)",
        fontSize: "var(--text-body-sm-size)",
        lineHeight: "var(--text-body-sm-line)",
        marginBottom: "var(--space-3)",
        ...style,
      }}
      {...rest}
    >
      {eyebrow ? (
        <div
          style={{
            fontFamily: "var(--font-mono)",
            fontSize: "var(--text-micro-size)",
            letterSpacing: "var(--text-micro-tracking)",
            marginBottom: "var(--space-1)",
            opacity: 0.85,
          }}
        >
          {eyebrow}
        </div>
      ) : null}
      {children}
    </div>
  );
}

import React from "react";

/* RI Digital — Card and its type subcomponents.
   Ported from components/core/Card.jsx.

   Three tones:
     default — Bone ground, hairline border, card shadow. The standalone card.
     surface — Sand well, no border and no shadow at all. The workhorse used
               inside a page; carries no elevation by design.
     inverse — Ironbark ground. A section treatment, not a dark theme.

   No left-border accent stripes, ever. */

export type CardTone = "default" | "surface" | "inverse";

const tones: Record<CardTone, React.CSSProperties> = {
  default: {
    background: "var(--color-bg-page)",
    border: "var(--border-hairline)",
    color: "var(--color-text-primary)",
    boxShadow: "var(--shadow-card)",
  },
  surface: {
    background: "var(--color-bg-surface)",
    color: "var(--color-text-primary)",
    border: "none",
    boxShadow: "none",
  },
  inverse: {
    background: "var(--color-bg-inverse)",
    color: "var(--color-text-inverse)",
    border: "none",
    boxShadow: "var(--shadow-lift)",
  },
};

export type CardProps = React.HTMLAttributes<HTMLDivElement> & {
  tone?: CardTone;
  padding?: string;
};

export function Card({
  tone = "default",
  padding,
  children,
  style,
  ...rest
}: CardProps) {
  return (
    <div
      style={{
        borderRadius: "var(--radius-lg)",
        padding: padding || "var(--pad-card)",
        fontFamily: "var(--font-body)",
        ...tones[tone],
        ...style,
      }}
      {...rest}
    >
      {children}
    </div>
  );
}

/** Rokkitt 700/22px — the card title treatment, so consumers never re-type it. */
export function CardTitle({
  children,
  style,
  ...rest
}: React.HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h4
      style={{
        fontFamily: "var(--font-display)",
        fontWeight: 700,
        fontSize: "22px",
        margin: "0 0 var(--space-2)",
        ...style,
      }}
      {...rest}
    >
      {children}
    </h4>
  );
}

export function CardBody({
  children,
  style,
  ...rest
}: React.HTMLAttributes<HTMLParagraphElement>) {
  return (
    <p
      style={{
        fontSize: "var(--text-body-sm-size)",
        color: "var(--color-text-secondary)",
        lineHeight: "var(--text-body-sm-line)",
        margin: 0,
        ...style,
      }}
      {...rest}
    >
      {children}
    </p>
  );
}

/** Space Mono 11px, wide tracking. ALL CAPS is the caller's job. */
export function CardEyebrow({
  children,
  style,
  ...rest
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      style={{
        fontFamily: "var(--font-mono)",
        fontSize: "var(--text-meta-size)",
        letterSpacing: "var(--text-meta-tracking)",
        color: "var(--color-brand-highlight)",
        marginBottom: "var(--gap-inline)",
        ...style,
      }}
      {...rest}
    >
      {children}
    </div>
  );
}

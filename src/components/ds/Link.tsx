"use client";

import React from "react";

/* RI Digital — Link.
   Ported from components/core/Link.jsx. Two forms: `underline` for inline
   links (a 40% Sunburn rule, not a text-decoration) and `arrow` for standalone
   links, which appends the one unicode glyph the brand uses. */

export type LinkProps = React.AnchorHTMLAttributes<HTMLAnchorElement> & {
  underline?: boolean;
  arrow?: boolean;
};

export function Link({
  underline = false,
  arrow = false,
  children,
  style,
  ...rest
}: LinkProps) {
  const [hover, setHover] = React.useState(false);
  return (
    <a
      style={{
        fontFamily: "var(--font-body)",
        fontWeight: 600,
        color: hover
          ? "var(--color-text-link-hover)"
          : "var(--color-text-link)",
        textDecoration: "none",
        borderBottom: underline ? "1px solid rgba(180,85,47,0.4)" : "none",
        transition: "var(--transition-colors)",
        ...style,
      }}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      {...rest}
    >
      {children}
      {arrow ? " →" : null}
    </a>
  );
}

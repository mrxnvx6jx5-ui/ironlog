"use client";

import React from "react";

/* RI Digital — Button.
   Ported from the design system's components/core/Button.jsx to TypeScript.
   Behaviour is unchanged: hover is a darker sibling colour (never opacity) —
   except primary, which is lighter on hover (see the comment on `hovers`
   below: that's a contrast fix, not a style choice) — solid variants carry
   the flat "press lip" shadow, and press does not shrink, scale or translate —
   the lip already reads as physical.

   `danger` is an IronLog addition, not in RI v1.0. It follows the same solid
   recipe as primary/secondary but draws from --color-status-* (see
   src/styles/ds/ironlog-status.css). */

export type ButtonVariant =
  | "primary"
  | "secondary"
  | "outline"
  | "ghost"
  | "danger";
export type ButtonSize = "sm" | "md" | "lg";

const base: React.CSSProperties = {
  fontFamily: "var(--font-body)",
  fontWeight: 600,
  border: "none",
  borderRadius: "var(--radius-md)",
  cursor: "pointer",
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  gap: "var(--space-2)",
  transition: "var(--transition-colors)",
  textDecoration: "none",
  lineHeight: 1.2,
  // #15: every size cleared 48px except sm (≈34px) — md sat right on the
  // edge too (≈46px). One floor on the shared base rather than per-size
  // padding math, so every button, every size, clears the touch target.
  minHeight: "48px",
  boxSizing: "border-box",
};

const sizes: Record<ButtonSize, React.CSSProperties> = {
  sm: { fontSize: "13px", padding: "9px 18px" },
  md: { fontSize: "15px", padding: "14px 26px" },
  lg: { fontSize: "17px", padding: "17px 32px" },
};

/* Outline sits 1.5px inside its own border, so the padding is reduced to keep
   the overall box identical to a solid button of the same size. */
const outlineSizes: Record<ButtonSize, React.CSSProperties> = {
  sm: { padding: "7.5px 16.5px" },
  md: { padding: "12.5px 24px" },
  lg: { padding: "15.5px 30.5px" },
};

const variants: Record<ButtonVariant, React.CSSProperties> = {
  primary: {
    color: "var(--color-text-on-primary)",
    background: "var(--color-brand-primary)",
    boxShadow: "var(--shadow-press)",
  },
  secondary: {
    color: "var(--color-text-on-secondary)",
    // #12: --color-brand-secondary itself stays Eucalypt — this button-only
    // token is Eucalypt-dark, see ironlog-mobile.css.
    background: "var(--color-button-secondary-bg)",
    boxShadow: "var(--shadow-press)",
  },
  outline: {
    color: "var(--color-text-primary)",
    background: "transparent",
    border: "var(--border-outline)",
  },
  ghost: {
    color: "var(--color-brand-accent)",
    background: "transparent",
  },
  danger: {
    color: "var(--color-status-danger-on)",
    background: "var(--color-status-danger)",
    boxShadow: "var(--shadow-press)",
  },
};

const hovers: Record<ButtonVariant, React.CSSProperties> = {
  // #11 follow-through: Ochre-dark doesn't clear AA against the new dark
  // text (see ironlog-mobile.css) — this is a lighter step, not a darker one.
  primary: { background: "var(--color-button-primary-bg-hover)" },
  // #12 follow-through: a new, darker-than-default step — see ironlog-mobile.css.
  secondary: { background: "var(--color-button-secondary-bg-hover)" },
  outline: {
    background: "var(--color-text-primary)",
    color: "var(--color-text-inverse)",
  },
  ghost: { background: "var(--color-wash-accent)" },
  danger: { background: "var(--color-status-danger-hover)" },
};

const disabledStyle: React.CSSProperties = {
  color: "var(--color-text-muted)",
  background: "var(--color-bg-sunken)",
  border: "none",
  boxShadow: "none",
  cursor: "not-allowed",
  opacity: 0.6,
};

type BaseProps = {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  icon?: React.ReactNode;
  children?: React.ReactNode;
};

type ButtonAsButton = BaseProps &
  Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "children"> & {
    href?: undefined;
  };

type ButtonAsLink = BaseProps &
  Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, "children"> & {
    href: string;
  };

export type ButtonProps = ButtonAsButton | ButtonAsLink;

export function Button(props: ButtonProps) {
  const {
    variant = "primary",
    size = "md",
    fullWidth = false,
    icon,
    children,
    style,
    ...rest
  } = props;
  const disabled = "disabled" in props ? Boolean(props.disabled) : false;
  const [hover, setHover] = React.useState(false);

  const pad =
    variant === "outline"
      ? { ...sizes[size], ...outlineSizes[size] }
      : sizes[size];
  /* Ghost has no fill, so it keeps its vertical padding but tightens
     horizontally to sit flush against neighbouring controls. */
  const ghostPad =
    variant === "ghost"
      ? { padding: `${sizes[size].padding?.toString().split(" ")[0]} 18px` }
      : null;

  const resolved: React.CSSProperties = {
    ...base,
    ...pad,
    ...ghostPad,
    ...variants[variant],
    ...(hover && !disabled ? hovers[variant] : null),
    ...(disabled ? disabledStyle : null),
    ...(fullWidth ? { width: "100%" } : null),
    ...style,
  };

  const handlers = {
    onMouseEnter: () => setHover(true),
    onMouseLeave: () => setHover(false),
  };

  if (typeof props.href === "string" && !disabled) {
    const anchorRest = rest as React.AnchorHTMLAttributes<HTMLAnchorElement>;
    return (
      <a style={resolved} {...anchorRest} {...handlers}>
        {icon}
        {children}
      </a>
    );
  }

  const buttonRest = rest as React.ButtonHTMLAttributes<HTMLButtonElement>;
  return (
    <button
      type={buttonRest.type ?? "button"}
      {...buttonRest}
      disabled={disabled}
      style={resolved}
      {...handlers}
    >
      {icon}
      {children}
    </button>
  );
}

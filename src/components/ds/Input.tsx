"use client";

import React from "react";

/* RI Digital — Input.
   Ported from components/forms/Input.jsx. Focus is a 1.5px Eucalypt border
   swap — no ring, no glow, no offset outline.

   #14: field text is 16px, not 15px — iOS Safari zooms the whole page on
   focus for anything under 16px, on every field this component (and Select)
   renders. */

export type InputProps = Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  "size"
> & {
  label?: React.ReactNode;
  /** Force the focus treatment on, for specimens and error states. */
  focused?: boolean;
  wrapperStyle?: React.CSSProperties;
};

export const labelStyle: React.CSSProperties = {
  display: "block",
  fontFamily: "var(--font-body)",
  fontSize: "var(--text-label-size)",
  fontWeight: 600,
  marginBottom: "7px",
  color: "var(--color-text-secondary)",
};

const field: React.CSSProperties = {
  width: "100%",
  fontFamily: "var(--font-body)",
  fontSize: "16px",
  color: "var(--color-text-primary)",
  background: "var(--color-bg-page)",
  borderRadius: "var(--radius-sm)",
  padding: "12px 14px",
  outline: "none",
  transition: "var(--transition-colors)",
};

export function Input({
  label,
  focused = false,
  style,
  wrapperStyle,
  onFocus,
  onBlur,
  ...rest
}: InputProps) {
  const [focus, setFocus] = React.useState(false);
  const active = focus || focused;
  return (
    <div style={wrapperStyle}>
      {label ? <label style={labelStyle}>{label}</label> : null}
      <input
        style={{
          ...field,
          border: active ? "var(--border-focus)" : "var(--border-default)",
          ...style,
        }}
        onFocus={(e) => {
          setFocus(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocus(false);
          onBlur?.(e);
        }}
        {...rest}
      />
    </div>
  );
}

/* Select is an IronLog addition — the guide specifies no select, but the app
   needs one and it should not drift. Same field recipe as Input, plus room for
   the native chevron. */
export type SelectProps = React.SelectHTMLAttributes<HTMLSelectElement> & {
  label?: React.ReactNode;
  wrapperStyle?: React.CSSProperties;
};

export function Select({
  label,
  style,
  wrapperStyle,
  children,
  onFocus,
  onBlur,
  ...rest
}: SelectProps) {
  const [focus, setFocus] = React.useState(false);
  return (
    <div style={wrapperStyle}>
      {label ? <label style={labelStyle}>{label}</label> : null}
      <select
        style={{
          ...field,
          paddingRight: "34px",
          cursor: "pointer",
          border: focus ? "var(--border-focus)" : "var(--border-default)",
          ...style,
        }}
        onFocus={(e) => {
          setFocus(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocus(false);
          onBlur?.(e);
        }}
        {...rest}
      >
        {children}
      </select>
    </div>
  );
}

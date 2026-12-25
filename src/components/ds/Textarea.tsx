"use client";

import React from "react";
import { labelStyle } from "./Input";

/* RI Digital — Textarea.
   Ported from components/forms/Textarea.jsx. Split out from the guide's Inputs
   section because it needs its own contract (resize: vertical, rows).

   #14: 16px, not 15px — same iOS zoom-on-focus fix as Input. */

export type TextareaProps = React.TextareaHTMLAttributes<HTMLTextAreaElement> & {
  label?: React.ReactNode;
  focused?: boolean;
  wrapperStyle?: React.CSSProperties;
};

export function Textarea({
  label,
  rows = 3,
  focused = false,
  style,
  wrapperStyle,
  onFocus,
  onBlur,
  ...rest
}: TextareaProps) {
  const [focus, setFocus] = React.useState(false);
  const active = focus || focused;
  return (
    <div style={wrapperStyle}>
      {label ? <label style={labelStyle}>{label}</label> : null}
      <textarea
        rows={rows}
        style={{
          width: "100%",
          fontFamily: "var(--font-body)",
          fontSize: "16px",
          color: "var(--color-text-primary)",
          background: "var(--color-bg-page)",
          border: active ? "var(--border-focus)" : "var(--border-default)",
          borderRadius: "var(--radius-sm)",
          padding: "12px 14px",
          outline: "none",
          resize: "vertical",
          transition: "var(--transition-colors)",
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

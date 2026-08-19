"use client";

import React from "react";

/* Switch is an IronLog addition — the RI Digital guide specifies no toggle, and
   the app needs the iOS settings idiom (airplane-mode style) for travel mode.
   Built from the same tokens as the rest of the system: brand fill when on,
   the standard hairline border when off, and the guide's focus treatment
   rather than a browser outline.

   It is a real <button role="switch">, so it is reachable by Tab, operated by
   Space/Enter, and announced with its state — none of which a styled <div>
   would give. */

export type SwitchProps = {
  checked: boolean;
  onChange: (next: boolean) => void;
  /** Accessible name. Pair with `describedBy` when a hint sits alongside. */
  label: string;
  /** Id of an element describing the consequence of flipping it. */
  describedBy?: string;
  disabled?: boolean;
  id?: string;
};

const TRACK_W = 51;
const TRACK_H = 31;
const KNOB = 27;
const PAD = (TRACK_H - KNOB) / 2;

export function Switch({ checked, onChange, label, describedBy, disabled = false, id }: SwitchProps) {
  const [focus, setFocus] = React.useState(false);

  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      aria-describedby={describedBy}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      onFocus={() => setFocus(true)}
      onBlur={() => setFocus(false)}
      style={{
        position: "relative",
        flexShrink: 0,
        width: `${TRACK_W}px`,
        height: `${TRACK_H}px`,
        padding: 0,
        borderRadius: `${TRACK_H}px`,
        cursor: disabled ? "not-allowed" : "pointer",
        opacity: disabled ? 0.5 : 1,
        background: checked ? "var(--color-brand-primary)" : "var(--color-bg-sunken)",
        border: focus ? "var(--border-focus)" : "var(--border-default)",
        transition: "var(--transition-colors)",
        outline: "none",
        WebkitTapHighlightColor: "transparent",
      }}
    >
      <span
        aria-hidden="true"
        style={{
          position: "absolute",
          top: `${PAD}px`,
          left: `${PAD}px`,
          width: `${KNOB}px`,
          height: `${KNOB}px`,
          borderRadius: "50%",
          background: "var(--color-bg-page)",
          boxShadow: "var(--shadow-sm)",
          // Translating rather than animating `left` keeps it on the compositor.
          transform: checked ? `translateX(${TRACK_W - KNOB - PAD * 2}px)` : "translateX(0)",
          transition: "transform 180ms ease",
        }}
      />
    </button>
  );
}

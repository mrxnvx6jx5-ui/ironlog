"use client";

import { stepBtn } from "@/components/app/log/styles";
import { eyebrow as meta } from "@/components/ds/text";

/**
 * A labelled −/value/+ control: TIME, DISTANCE and REST per exercise, and the
 * AMRAP rounds-completed counter. One definition so the 48px touch-target fix
 * (docs/ui-refactor.md, problem #4) applies everywhere this shape is used,
 * not just wherever got edited.
 */
export default function StepperControl({
  label,
  value,
  onDecrease,
  onIncrease,
  decreaseLabel,
  increaseLabel,
  title,
  valueWidth = "42px",
  valueSize = "var(--text-label-size)",
}: {
  label: string;
  value: string;
  onDecrease: () => void;
  onIncrease: () => void;
  decreaseLabel: string;
  increaseLabel: string;
  title?: string;
  valueWidth?: string;
  valueSize?: string;
}) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: "8px", flexShrink: 0 }} title={title}>
      <span style={meta}>{label}</span>
      <button type="button" onClick={onDecrease} aria-label={decreaseLabel} style={stepBtn}>−</button>
      <span
        style={{
          color: "var(--color-text-secondary)", fontFamily: "var(--font-mono)", fontSize: valueSize,
          fontVariantNumeric: "tabular-nums", minWidth: valueWidth, textAlign: "center",
        }}
      >
        {value}
      </span>
      <button type="button" onClick={onIncrease} aria-label={increaseLabel} style={stepBtn}>+</button>
    </div>
  );
}

"use client";

import type { ReactNode } from "react";
import StepperControl from "@/components/app/log/StepperControl";

/**
 * An exercise card's header: badge, name, and the TIME/DISTANCE/REST
 * steppers. docs/ui-refactor.md, problem #5 — the whole thing used to be one
 * row with no wrap at the outer level, so a timed or distance exercise's
 * second stepper landed on top of the name at 375px (worse at 320px, for
 * every exercise). Now it's two rows: the name on its own, full width, then
 * every stepper below it, wrapping if it has to.
 *
 * "The rest, time and distance settings get their own line" — this is that
 * line; see docs/ui-refactor.md, "The set row".
 */
export default function ExerciseCardHeader({
  badge,
  name,
  removable,
  onRemove,
  removeDisabled,
  timeControl,
  distanceControl,
  restControl,
}: {
  badge: ReactNode;
  name: string;
  removable: boolean;
  onRemove: () => void;
  removeDisabled?: boolean;
  timeControl?: { value: string; onDecrease: () => void; onIncrease: () => void };
  distanceControl?: { value: string; onDecrease: () => void; onIncrease: () => void };
  restControl: { value: string; onDecrease: () => void; onIncrease: () => void };
}) {
  return (
    <div style={{ marginBottom: "var(--gap-inline)" }}>
      <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)", flexWrap: "wrap", marginBottom: "8px" }}>
        {badge}
        <h3 style={{ fontFamily: "var(--font-display)", color: "var(--color-text-primary)", fontSize: "22px", fontWeight: 700, margin: 0, flex: "1 1 auto", minWidth: 0 }}>
          {name}
        </h3>
        {removable && (
          <button
            type="button"
            onClick={onRemove}
            disabled={removeDisabled}
            title="Remove this added exercise"
            style={{
              background: "transparent", border: "1px solid var(--color-status-danger)", borderRadius: "6px",
              color: "var(--color-status-danger)", fontFamily: "var(--font-body)", fontSize: "var(--text-meta-size)",
              fontWeight: 600, padding: "4px 10px", cursor: "pointer", flexShrink: 0, whiteSpace: "nowrap",
              minHeight: "32px",
            }}
          >
            Remove
          </button>
        )}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", rowGap: "8px" }}>
        {timeControl && (
          <StepperControl
            label="TIME" title="Time per set" value={timeControl.value}
            onDecrease={timeControl.onDecrease} onIncrease={timeControl.onIncrease}
            decreaseLabel="Decrease time per set" increaseLabel="Increase time per set"
          />
        )}
        {distanceControl && (
          <StepperControl
            label="DISTANCE" title="Distance per set" value={distanceControl.value}
            onDecrease={distanceControl.onDecrease} onIncrease={distanceControl.onIncrease}
            decreaseLabel="Decrease distance per set" increaseLabel="Increase distance per set"
          />
        )}
        <StepperControl
          label="REST" title="Rest between sets" value={restControl.value}
          onDecrease={restControl.onDecrease} onIncrease={restControl.onIncrease}
          decreaseLabel="Decrease rest" increaseLabel="Increase rest"
        />
      </div>
    </div>
  );
}

"use client";

import type { CSSProperties, ReactNode } from "react";
import { cellInput, tickBtn } from "@/components/app/log/styles";

/**
 * One set, in the logger. docs/ui-refactor.md, "The set row":
 *
 *   Row contents: set label, reps, load, tick. Nothing else.
 *
 * Remove used to sit here too, 6px from the tick (problem #3) — it's gone;
 * see RemoveSetRow for where it moved to. `labelCell` and `valueCell` are
 * supplied by the caller rather than decided in here: the single-exercise
 * card wants a centred mono round number and a reps/distance box or a
 * SetTimer; the superset block wants a left-aligned, ellipsis-truncated
 * exercise name and its own border. SetRow owns only what's common to
 * both — the grid, the load box, and the tick.
 */
export default function SetRow({
  cols,
  labelCell,
  valueCell,
  load,
  onLoadChange,
  loadAriaLabel,
  loadInputStyle,
  done,
  onToggleDone,
  tickAriaLabel,
  style,
}: {
  cols: string;
  labelCell: ReactNode;
  valueCell: ReactNode;
  load: string;
  onLoadChange: (value: string) => void;
  loadAriaLabel: string;
  /** Override for the load box — the superset block runs a tighter padding
   *  than the card. */
  loadInputStyle?: CSSProperties;
  done: boolean;
  onToggleDone: () => void;
  tickAriaLabel: string;
  /** Merged onto the row's own grid container — background, border, padding,
   *  spacing below it, whatever the caller's context needs. */
  style?: CSSProperties;
}) {
  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: cols,
        gap: "8px",
        marginBottom: "8px",
        alignItems: "center",
        background: "transparent",
        borderRadius: "6px",
        ...style,
      }}
    >
      {labelCell}
      {valueCell}
      <input
        value={load}
        onChange={(e) => onLoadChange(e.target.value)}
        placeholder="0"
        inputMode="decimal"
        aria-label={loadAriaLabel}
        style={{ ...cellInput, ...loadInputStyle, opacity: done ? 0.5 : 1 }}
      />
      <button
        type="button"
        onClick={onToggleDone}
        title="Tick when this set is done"
        aria-pressed={done}
        aria-label={tickAriaLabel}
        style={tickBtn(done)}
      >
        {done ? "✓" : ""}
      </button>
    </div>
  );
}

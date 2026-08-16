"use client";

import { Tag, type TagTone } from "@/components/ds";
import { micro } from "@/components/ds/text";
import type { FocusLabel } from "@/lib/programs/week-focus";

export type WeekFocusProps = {
  week: number | null;
  totalWeeks: number | null;
  focus: FocusLabel | string | null;
  detail?: string | null;
  /** Full-width banner for Today; inline chip for the calendar. */
  variant?: "banner" | "chip";
};

/**
 * "Week 4 of 4 · Deload".
 *
 * Toned from the brand palette rather than the status colours — a deload is not
 * an error state, it is a planned part of the block, and colouring it like a
 * warning would tell the athlete the wrong thing. Eucalypt reads as "ease off",
 * Sunburn as "this is the hard week".
 */
const TONE: Record<string, TagTone> = {
  Deload: "eucalypt",
  Peak: "sunburn",
  Intensification: "ochre",
  Accumulation: "gumleaf",
  Technique: "neutral",
  Progression: "neutral",
};
export default function WeekFocusBadge({ week, totalWeeks, focus, detail, variant = "chip" }: WeekFocusProps) {
  if (week === null || !focus) return null;

  const label = totalWeeks ? `Week ${week} of ${totalWeeks}` : `Week ${week}`;
  const tone = TONE[String(focus)] ?? "neutral";

  if (variant === "chip") {
    return (
      <span style={{ display: "inline-flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
        <Tag tone={tone} size="sm">{focus}</Tag>
        <span style={micro}>{label}</span>
      </span>
    );
  }

  return (
    <div
      style={{
        background: "var(--color-bg-surface)",
        border: "var(--border-hairline)",
        borderRadius: "var(--radius-md)",
        padding: "var(--space-3)",
        marginBottom: "var(--space-3)",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
        <Tag tone={tone} size="sm">{focus}</Tag>
        <span style={{ fontSize: "15px", fontWeight: 600, color: "var(--color-text-primary)" }}>{label}</span>
      </div>
      {detail && (
        <p style={{ ...micro, margin: "var(--space-2) 0 0", lineHeight: 1.5 }}>{detail}</p>
      )}
    </div>
  );
}

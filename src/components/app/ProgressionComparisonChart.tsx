"use client";

import { eyebrow, micro, microLabel } from "@/components/ds/text";
import type { ComparisonWeek, TrackingVerdict } from "@/lib/programs/progression-actual";

/**
 * The planned ladder and what was actually logged, as two lines sharing one
 * axis — the block-complete screen's answer to "did training track the
 * plan?". Sibling to ProgressionChart (the planned-only version shown
 * mid-block), not a replacement for it: this one needs WorkoutLog history, so
 * it only makes sense once there's a finished block to look back on.
 *
 * Planned is drawn dashed and recessive — it's the reference line, not the
 * headline. Actual is the solid, weighted line: it's what happened, and it's
 * what the athlete is here to see.
 */

const H = 150;
const PAD_L = 36;
const PAD_T = 14;
const PAD_B = 26;
const STEP = 60;
const PLANNED = "var(--color-text-muted)";
const ACTUAL = "var(--color-brand-secondary)";

const VERDICT_LABEL: Record<TrackingVerdict, string> = {
  ahead: "Ahead of plan",
  "on-plan": "On plan",
  behind: "Behind plan",
  "no-data": "Not enough logged to compare",
};
const VERDICT_TONE: Record<TrackingVerdict, string> = {
  ahead: "var(--color-status-success)",
  "on-plan": "var(--color-brand-secondary)",
  behind: "var(--color-status-danger)",
  "no-data": "var(--color-text-muted)",
};

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export default function ProgressionComparisonChart({
  weeks,
  verdict,
}: {
  weeks: ComparisonWeek[];
  verdict: TrackingVerdict;
}) {
  const plannedPoints = weeks.filter((w): w is ComparisonWeek & { plannedLoad: number } => w.plannedLoad !== null);
  const actualPoints = weeks.filter((w): w is ComparisonWeek & { actualLoad: number } => w.actualLoad !== null);
  const chartable = plannedPoints.length >= 2;

  let width = 0, plotH = 0, yMin = 0, yMax = 0, ticks: number[] = [];
  if (chartable) {
    width = PAD_L + (weeks.length - 1) * STEP + 24;
    plotH = H - PAD_T - PAD_B;
    const loads = [...plannedPoints.map((w) => w.plannedLoad), ...actualPoints.map((w) => w.actualLoad)];
    const lo = Math.min(...loads);
    const hi = Math.max(...loads);
    const pad = Math.max(2.5, (hi - lo) * 0.2);
    yMin = Math.max(0, lo - pad);
    yMax = hi + pad;
    ticks = [yMin, (yMin + yMax) / 2, yMax].map(round1);
  }

  // Indexed by position in `weeks`, not by week number — a gap in the actual
  // history (a week never logged) breaks the actual line rather than
  // interpolating across it, which would draw progress that didn't happen.
  const x = (i: number) => PAD_L + i * STEP;
  const y = (load: number) => PAD_T + plotH - ((load - yMin) / (yMax - yMin)) * plotH;

  return (
    <div>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: "var(--space-2)", flexWrap: "wrap", marginBottom: "var(--space-1)" }}>
        <span style={eyebrow}>{VERDICT_LABEL[verdict]}</span>
      </div>

      {chartable && (
        <div style={{ overflowX: "auto", paddingBottom: "var(--space-1)" }}>
          <svg
            width={Math.max(width, 200)}
            height={H}
            role="img"
            aria-label={`Planned versus actual load by week — ${VERDICT_LABEL[verdict].toLowerCase()}`}
            style={{ display: "block" }}
          >
            {ticks.map((t, i) => (
              <g key={i}>
                <line x1={PAD_L} x2={width} y1={y(t)} y2={y(t)} stroke="var(--color-border-hairline-soft)" strokeWidth={1} />
                <text
                  x={PAD_L - 8} y={y(t) + 4} textAnchor="end"
                  fontSize={10} fill="var(--color-text-muted)"
                  style={{ fontFamily: "var(--font-mono)", fontVariantNumeric: "tabular-nums" }}
                >
                  {t}
                </text>
              </g>
            ))}

            {/* Planned — dashed, recessive; the reference line. */}
            <polyline
              points={plannedPoints.map((w) => `${x(weeks.indexOf(w))},${y(w.plannedLoad)}`).join(" ")}
              fill="none" stroke={PLANNED} strokeWidth={1.5} strokeDasharray="4 3"
              strokeLinejoin="round" strokeLinecap="round"
            />
            {plannedPoints.map((w) => (
              <circle key={`p${w.week}`} cx={x(weeks.indexOf(w))} cy={y(w.plannedLoad)} r={3} fill="var(--color-bg-page)" stroke={PLANNED} strokeWidth={1.5} />
            ))}

            {/* Actual — solid, weighted; what happened. */}
            <polyline
              points={actualPoints.map((w) => `${x(weeks.indexOf(w))},${y(w.actualLoad)}`).join(" ")}
              fill="none" stroke={ACTUAL} strokeWidth={2.5}
              strokeLinejoin="round" strokeLinecap="round"
            />
            {actualPoints.map((w) => {
              const last = w === actualPoints[actualPoints.length - 1];
              return (
                <g key={`a${w.week}`}>
                  <circle cx={x(weeks.indexOf(w))} cy={y(w.actualLoad)} r={6} fill="var(--color-bg-page)" />
                  <circle cx={x(weeks.indexOf(w))} cy={y(w.actualLoad)} r={5} fill={ACTUAL} stroke={ACTUAL} strokeWidth={2} />
                  <title>{`Week ${w.week} · planned ${w.plannedLoad ?? "—"}kg, actual ${w.actualLoad}kg${w.actualReps ? ` x${w.actualReps}` : ""}`}</title>
                  {last && (
                    <text
                      x={x(weeks.indexOf(w)) + 8} y={y(w.actualLoad) + 4} textAnchor="start"
                      fontSize={11} fontWeight={700} fill="var(--color-text-primary)"
                      style={{ fontFamily: "var(--font-mono)", fontVariantNumeric: "tabular-nums" }}
                    >
                      {w.actualLoad}kg
                    </text>
                  )}
                </g>
              );
            })}

            {weeks.map((w, i) => (
              <text
                key={w.week}
                x={x(i)} y={PAD_T + plotH + 18} textAnchor="middle"
                fontSize={10} fill="var(--color-text-muted)"
                style={{ fontFamily: "var(--font-mono)" }}
              >
                W{w.week}
              </text>
            ))}
          </svg>
          <div style={{ display: "flex", gap: "var(--space-3)", marginTop: "var(--space-2)" }}>
            <Key stroke={PLANNED} dashed label="Planned" />
            <Key stroke={ACTUAL} label="Actual" />
          </div>
        </div>
      )}

      {!chartable && (
        <p style={{ ...micro, marginBottom: "var(--space-2)" }}>
          This lift&rsquo;s plan doesn&rsquo;t name a loaded week-by-week ladder, so there&rsquo;s no line to chart — see the weeks below.
        </p>
      )}

      <div style={{ display: "grid", gap: "2px", marginTop: chartable ? "var(--space-2)" : 0 }}>
        {weeks.map((w, i) => (
          <div
            key={w.week}
            style={{
              display: "flex", alignItems: "baseline", gap: "var(--space-2)", flexWrap: "wrap",
              padding: "5px 0", borderTop: i === 0 ? "none" : "var(--border-hairline)",
            }}
          >
            <span style={{ ...eyebrow, minWidth: "44px", flexShrink: 0 }}>WK {w.week}</span>
            <span style={{ ...microLabel, textTransform: "none", letterSpacing: 0, color: "var(--color-text-secondary)" }}>
              Planned {w.plannedNote || "—"}
              {w.actualLoad !== null ? ` · Actual ${w.actualLoad}kg${w.actualReps ? ` x${w.actualReps}` : ""}` : " · Not logged"}
            </span>
          </div>
        ))}
      </div>

      <div style={{ ...micro, marginTop: "var(--space-2)", color: VERDICT_TONE[verdict] }}>
        {verdict === "ahead" && "The last comparable week beat the plan's prescribed load by more than 2.5%."}
        {verdict === "on-plan" && "The last comparable week landed within 2.5% of the plan's prescribed load."}
        {verdict === "behind" && "The last comparable week fell short of the plan's prescribed load by more than 2.5% — the next block's starting point should account for that, not pretend it didn't happen."}
        {verdict === "no-data" && "No week has both a planned load and a logged top set to compare."}
      </div>
    </div>
  );
}

function Key({ stroke, label, dashed }: { stroke: string; label: string; dashed?: boolean }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
      <svg width="16" height="8" aria-hidden="true">
        <line x1={0} y1={4} x2={16} y2={4} stroke={stroke} strokeWidth={dashed ? 1.5 : 2.5} strokeDasharray={dashed ? "4 3" : undefined} />
      </svg>
      <span style={microLabel}>{label}</span>
    </span>
  );
}

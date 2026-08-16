"use client";

import {
  axisTicks,
  chooseMetric,
  toStackedBars,
  type AdherencePoint,
} from "@/lib/progress/adherence";
import { micro, microLabel } from "@/components/ds/text";

/**
 * Programmed vs completed, as stacked bars.
 *
 * Measured in KILOS where the programming sets a load — prescribed 100kg,
 * lifted 90kg, and the 10kg gap is the top of the bar. Sets are the fallback
 * for bodyweight and mobility work, which has no target weight to fall short
 * of; a kilo chart there would be blank rather than informative.
 *
 * Each bar is one planned occurrence. The stack reads bottom-up:
 *   completed (Eucalypt)  — what was actually lifted
 *   missed    (hairline)  — the gap to the prescribed load
 *   extra     (Ochre)     — lifted beyond the prescription
 *
 * Completed and missed together make the prescription, so the solid portion of
 * a bar is literally the fraction of the session that happened. Extra sits on
 * top because it isn't part of the prescription being measured against.
 *
 * Hand-drawn SVG rather than a charting library: the whole chart is four rects
 * and some text, and a dependency would cost more than it saves.
 */

const BAR_W = 26;
const GAP = 12;
const H = 180;
const PAD_L = 30;
const PAD_B = 44;

const FILL = {
  completed: "var(--color-brand-secondary)",
  extra: "var(--color-brand-primary)",
} as const;

function shortDate(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso.slice(5);
  return d.toLocaleDateString("en-AU", { day: "numeric", month: "short", timeZone: "UTC" });
}

export default function AdherenceChart({ points }: { points: AdherencePoint[] }) {
  const metric = chooseMetric(points);
  const { bars, max, unit } = toStackedBars(points, metric);
  const value = (p: AdherencePoint) =>
    metric === "load"
      ? { prog: p.programmedLoad ?? 0, done: p.completedLoad ?? 0 }
      : { prog: p.programmedSets, done: p.completedSets };

  if (points.length === 0) {
    return (
      <p style={micro}>
        Nothing scheduled yet — the chart appears once this exercise&rsquo;s sessions are on the calendar.
      </p>
    );
  }

  const ticks = axisTicks(max);
  const width = PAD_L + bars.length * (BAR_W + GAP) + GAP;
  const plotH = H - PAD_B;

  return (
    <div>
      <div style={{ ...microLabel, marginBottom: "var(--space-1)" }}>
        {metric === "load" ? "Working load (kg)" : "Working sets"}
      </div>
      {/* Wide series scroll inside the card rather than pushing the page sideways. */}
      <div style={{ overflowX: "auto", paddingBottom: "var(--space-1)" }}>
        <svg
          width={Math.max(width, 260)}
          height={H}
          role="img"
          aria-label={`Programmed versus completed ${unit} across ${points.length} scheduled sessions`}
          style={{ display: "block" }}
        >
          {/* Gridlines + y-axis */}
          {ticks.map((t) => {
            const y = plotH - (max === 0 ? 0 : (t / max) * plotH);
            return (
              <g key={t}>
                <line
                  x1={PAD_L} x2={width} y1={y} y2={y}
                  stroke="var(--color-border-hairline-soft)" strokeWidth={1}
                />
                <text
                  x={PAD_L - 8} y={y + 4} textAnchor="end"
                  fontSize={10} fill="var(--color-text-muted)"
                  style={{ fontFamily: "var(--font-mono)" }}
                >
                  {t}
                </text>
              </g>
            );
          })}

          {bars.map((bar, i) => {
            const x = PAD_L + GAP / 2 + i * (BAR_W + GAP);
            const hCompleted = bar.completed * plotH;
            const hMissed = bar.missed * plotH;
            const hExtra = bar.extra * plotH;
            // Upcoming bars draw their prescription as an outline only.
            const hPlanned = max === 0 ? 0 : (value(bar.point).prog / max) * plotH;

            // Painted bottom-up: completed sits on the axis, missed continues
            // the prescription above it, extra tops the whole thing off.
            const yCompleted = plotH - hCompleted;
            const yMissed = yCompleted - hMissed;
            const yExtra = yMissed - hExtra;

            return (
              <g key={`${bar.point.date}-${i}`}>
                {hCompleted > 0 && (
                  <rect x={x} y={yCompleted} width={BAR_W} height={hCompleted} fill={FILL.completed} />
                )}
                {/* Not done. Upcoming sessions show the prescription as a
                    dashed outline instead — they aren't a shortfall yet, and
                    drawing them like one reads as failure on day one. */}
                {hMissed > 0 && (
                  <rect
                    x={x} y={yMissed} width={BAR_W} height={hMissed}
                    fill="var(--color-bg-sunken)"
                    stroke="var(--color-border-default)" strokeWidth={1}
                  />
                )}
                {bar.point.isUpcoming && hPlanned > 0 && (
                  <rect
                    x={x} y={plotH - hPlanned} width={BAR_W} height={hPlanned}
                    fill="none" stroke="var(--color-border-default)"
                    strokeWidth={1} strokeDasharray="3 3"
                  />
                )}
                {hExtra > 0 && (
                  <rect x={x} y={yExtra} width={BAR_W} height={hExtra} fill={FILL.extra} />
                )}
                <title>
                  {`${shortDate(bar.point.date)} · ${bar.point.sessionName}\n`}
                  {bar.point.isUpcoming
                    ? `${value(bar.point).prog}${unit === "kg" ? "kg" : " sets"} programmed — not due yet`
                    : metric === "load"
                      ? `programmed ${bar.point.programmedLoad}kg, lifted ${bar.point.completedLoad ?? 0}kg` +
                        (bar.point.completedAvgLoad !== null ? ` (avg ${bar.point.completedAvgLoad}kg)` : "") +
                        `\n${bar.point.completedSets}/${bar.point.programmedSets} sets`
                      : `programmed ${bar.point.programmedSets} sets, completed ${bar.point.completedSets}`}
                </title>
                <text
                  x={x + BAR_W / 2} y={plotH + 16} textAnchor="middle"
                  fontSize={10} fill="var(--color-text-muted)"
                  style={{ fontFamily: "var(--font-mono)" }}
                >
                  {shortDate(bar.point.date)}
                </text>
                <text
                  x={x + BAR_W / 2} y={plotH + 30} textAnchor="middle"
                  fontSize={10} fill="var(--color-text-secondary)"
                  style={{ fontFamily: "var(--font-mono)" }}
                >
                  {bar.point.isUpcoming ? "—" : `${value(bar.point).done}/${value(bar.point).prog}`}
                </text>
              </g>
            );
          })}

          {/* Baseline */}
          <line x1={PAD_L} x2={width} y1={plotH} y2={plotH} stroke="var(--color-border-strong)" strokeWidth={1} />
        </svg>
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-3)", marginTop: "var(--space-2)" }}>
        <Key fill={FILL.completed} label={metric === "load" ? "Lifted" : "Completed"} />
        <Key fill="var(--color-bg-sunken)" outlined label={metric === "load" ? "Short of target" : "Not done"} />
        <Key fill={FILL.extra} label={metric === "load" ? "Above target" : "Beyond program"} />
        <Key fill="transparent" outlined label="Upcoming" />
      </div>
    </div>
  );
}

function Key({ fill, label, outlined }: { fill: string; label: string; outlined?: boolean }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
      <span
        style={{
          width: "12px", height: "12px", background: fill, borderRadius: "2px",
          border: outlined ? "1px solid var(--color-border-default)" : "none",
        }}
      />
      <span style={microLabel}>{label}</span>
    </span>
  );
}

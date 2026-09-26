"use client";

import { eyebrow, micro, microLabel } from "@/components/ds/text";
import type { WeekPlanEntry } from "@/lib/programs/weekly-plan";

/**
 * The planned load ladder for one exercise, as a line — what the block says
 * will happen, not what actually did (see lib/programs/program-summary for
 * that half). One series per chart, always: an exercise's own plan against
 * its own weeks, never several lifts sharing an axis that would force their
 * very different working weights onto one scale.
 *
 * Hand-drawn SVG in the same house style as AdherenceChart — a `<title>` per
 * point rather than a custom hover layer, because every value it would show
 * is already sitting in the week list underneath, printed and readable
 * without hovering anything.
 *
 * The Y-axis is NOT pinned to zero. A bar has to start at zero because its
 * area is the value; a line's job here is the shape of the climb, and a
 * 100kg to 110kg block would compress to a sliver of a 0-anchored chart. The
 * domain is the ladder's own range with a little air around it instead.
 */

const H = 150;
const PAD_L = 36;
const PAD_T = 14;
const PAD_B = 26;
const STEP = 60;
const LINE = "var(--color-brand-secondary)";

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export default function ProgressionChart({ ladder }: { ladder: WeekPlanEntry[] }) {
  const loadedPoints = ladder.filter((w): w is WeekPlanEntry & { load: number } => w.load !== null);

  // Fewer than two loaded weeks isn't a trend — a bodyweight-anchored lift
  // (chin-up progresses in reps, not kg) or a plan that only names one week.
  // The week list below still carries every note either way.
  const chartable = loadedPoints.length >= 2;

  let width = 0, plotH = 0, yMin = 0, yMax = 0, ticks: number[] = [];
  if (chartable) {
    width = PAD_L + (loadedPoints.length - 1) * STEP + 24;
    plotH = H - PAD_T - PAD_B;
    const loads = loadedPoints.map((w) => w.load);
    const lo = Math.min(...loads);
    const hi = Math.max(...loads);
    // A flat ladder (every week the same load) gets a fixed 5kg window so the
    // line still has somewhere to sit rather than pinning to the frame.
    const pad = Math.max(2.5, (hi - lo) * 0.2);
    yMin = Math.max(0, lo - pad);
    yMax = hi + pad;
    ticks = [yMin, (yMin + yMax) / 2, yMax].map(round1);
  }

  const x = (i: number) => PAD_L + i * STEP;
  const y = (load: number) => PAD_T + plotH - ((load - yMin) / (yMax - yMin)) * plotH;

  return (
    <div>
      {chartable && (
        <div style={{ overflowX: "auto", paddingBottom: "var(--space-1)" }}>
          <svg
            width={Math.max(width, 200)}
            height={H}
            role="img"
            aria-label={`Planned load by week, ${loadedPoints[0].load}kg to ${loadedPoints[loadedPoints.length - 1].load}kg across ${loadedPoints.length} weeks`}
            style={{ display: "block" }}
          >
            {/* Recessive gridlines + y-axis — the line is the only loud thing here. */}
            {ticks.map((t, i) => (
              <g key={i}>
                <line
                  x1={PAD_L} x2={width} y1={y(t)} y2={y(t)}
                  stroke="var(--color-border-hairline-soft)" strokeWidth={1}
                />
                <text
                  x={PAD_L - 8} y={y(t) + 4} textAnchor="end"
                  fontSize={10} fill="var(--color-text-muted)"
                  style={{ fontFamily: "var(--font-mono)", fontVariantNumeric: "tabular-nums" }}
                >
                  {t}
                </text>
              </g>
            ))}

            {/* The line itself — 2px, round joins, no fill under it (a wash
                would imply "volume", which isn't what a load ladder means). */}
            <polyline
              points={loadedPoints.map((w, i) => `${x(i)},${y(w.load)}`).join(" ")}
              fill="none" stroke={LINE} strokeWidth={2}
              strokeLinejoin="round" strokeLinecap="round"
            />

            {loadedPoints.map((w, i) => {
              const isDeload = w.note.toLowerCase().includes("deload");
              const last = i === loadedPoints.length - 1;
              return (
                <g key={w.week}>
                  {/* 2px surface ring keeps the marker legible where the line
                      crosses under it — the spacer, not a border. */}
                  <circle cx={x(i)} cy={y(w.load)} r={6} fill="var(--color-bg-page)" />
                  <circle
                    cx={x(i)} cy={y(w.load)} r={5}
                    fill={isDeload ? "var(--color-bg-page)" : LINE}
                    stroke={LINE} strokeWidth={2}
                  />
                  <title>{`Week ${w.week}${isDeload ? " (deload)" : ""} · ${w.load}kg\n${w.note}`}</title>
                  {/* Direct label at the line's end only — the rest live in
                      the ticks and the week list, not stamped on every dot. */}
                  {last && (
                    <text
                      x={x(i) + 8} y={y(w.load) + 4} textAnchor="start"
                      fontSize={11} fontWeight={700} fill="var(--color-text-primary)"
                      style={{ fontFamily: "var(--font-mono)", fontVariantNumeric: "tabular-nums" }}
                    >
                      {w.load}kg
                    </text>
                  )}
                  <text
                    x={x(i)} y={PAD_T + plotH + 18} textAnchor="middle"
                    fontSize={10} fill="var(--color-text-muted)"
                    style={{ fontFamily: "var(--font-mono)" }}
                  >
                    W{w.week}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      )}

      {!chartable && (
        <p style={{ ...micro, marginBottom: "var(--space-2)" }}>
          {loadedPoints.length === 1
            ? "Only one week names a working load — not enough to plot a trend."
            : "This lift progresses by reps, not load, so there's no ladder to chart — see the weeks below."}
        </p>
      )}

      {/* The always-visible companion to the chart: every week's own line,
          exactly as written — the table view a hover-only chart would owe
          the reader, and for a bodyweight lift this is the whole story. */}
      <div style={{ display: "grid", gap: "2px", marginTop: chartable ? "var(--space-2)" : 0 }}>
        {ladder.map((w, i) => (
          <div
            key={w.week}
            style={{
              display: "flex", alignItems: "baseline", gap: "var(--space-2)", flexWrap: "wrap",
              padding: "5px 0", borderTop: i === 0 ? "none" : "var(--border-hairline)",
            }}
          >
            <span style={{ ...eyebrow, minWidth: "44px", flexShrink: 0 }}>WK {w.week}</span>
            <span style={{ ...microLabel, textTransform: "none", letterSpacing: 0, color: "var(--color-text-secondary)" }}>{w.note}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

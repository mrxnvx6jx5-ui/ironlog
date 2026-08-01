"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  aggregateExercisePBs,
  exerciseTimeline,
  round1,
  type HistoryWorkout,
  type ExercisePB,
  type ExercisePoint,
} from "@/lib/history/stats";
import { Button, Card } from "@/components/ds";

export default function ExerciseDetailPage() {
  const router = useRouter();
  const params = useParams();
  const name = decodeURIComponent(String(params.name ?? ""));

  const [workouts, setWorkouts] = useState<HistoryWorkout[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/history")
      .then((res) => { if (res.status === 401) { router.push("/login"); return null; } return res.json(); })
      .then((data) => { if (data?.workouts) setWorkouts(data.workouts); setLoading(false); })
      .catch(() => setLoading(false));
  }, [router]);

  const pb: ExercisePB | undefined = useMemo(
    () => aggregateExercisePBs(workouts).find((p) => p.name === name),
    [workouts, name]
  );
  const timeline: ExercisePoint[] = useMemo(() => exerciseTimeline(workouts, name), [workouts, name]);

  // Every logged set for this exercise → count and average load.
  const allSets = useMemo(() => timeline.flatMap((t) => t.sets), [timeline]);
  const liftsRecorded = allSets.length;
  const avgLoad = useMemo(
    () => (allSets.length ? round1(allSets.reduce((a, s) => a + s.load, 0) / allSets.length) : 0),
    [allSets]
  );

  return (
    <div style={{ minHeight: "100vh", background: "var(--color-bg-canvas)", fontFamily: "var(--font-body)" }}>
      <div style={{ background: "var(--color-bg-page)", borderBottom: "var(--border-hairline)", padding: "var(--space-3) var(--space-4)", display: "flex", alignItems: "center", gap: "12px" }}>
        <Button variant="outline" size="sm" onClick={() => router.push("/history")}>Back</Button>
        <h1 style={{ fontFamily: "var(--font-display)", color: "var(--color-text-primary)", fontSize: "var(--text-h3-size)", fontWeight: 700, margin: 0 }}>{name}</h1>
      </div>

      <div style={{ maxWidth: "720px", margin: "0 auto", padding: "var(--space-4) var(--space-4) var(--space-10)" }}>
        {loading ? (
          <p style={muted}>Loading…</p>
        ) : !pb ? (
          <p style={muted}>No history recorded for this exercise yet.</p>
        ) : (
          <>
            {/* PB cards */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "var(--gap-inline)", marginBottom: "var(--gap-inline)" }}>
              <Stat label="HEAVIEST" value={`${pb.heaviestLoad} kg`} />
              <Stat label="EST. 1RM" value={`${pb.best1RM} kg`} />
              <Stat label="EST. 3RM" value={`${pb.best3RM} kg`} />
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: "var(--gap-inline)", marginBottom: "12px" }}>
              <Stat label="LIFTS RECORDED" value={String(liftsRecorded)} />
              <Stat label="AVG LIFT WEIGHT" value={`${avgLoad} kg`} />
            </div>

            <Card padding="var(--space-3)" style={{ marginBottom: "var(--gap-inline)" }}>
              <div style={eyebrow}>LAST SESSION</div>
              <div style={{ fontSize: "15px", color: "var(--color-text-primary)", marginTop: "var(--space-1)" }}>
                {pb.lastHeaviest} kg — <strong style={{ color: pb.lastPercentOfPB >= 100 ? "var(--color-status-success)" : "var(--color-brand-primary)" }}>{pb.lastPercentOfPB}%</strong> of your heaviest
                {pb.lastDate ? ` · ${new Date(pb.lastDate).toLocaleDateString()}` : ""}
              </div>
            </Card>

            {/* Weight-over-time chart with the PB reference line */}
            <h2 style={{ ...eyebrow, margin: "var(--space-4) 0 var(--gap-inline)", fontSize: "var(--text-eyebrow-size)", letterSpacing: "var(--text-eyebrow-tracking)" }}>
              WEIGHT OVER TIME · {timeline.length} SESSION{timeline.length === 1 ? "" : "S"}
            </h2>
            <Card padding="var(--space-3)" style={{ marginBottom: "var(--gap-inline)" }}>
              <WeightChart timeline={timeline} pbLoad={pb.heaviestLoad} />
            </Card>

            {/* Per-session detail */}
            <Card padding="var(--space-3)">
              {timeline.slice().reverse().map((t) => (
                <div key={t.date} style={{ display: "flex", justifyContent: "space-between", gap: "12px", padding: "var(--space-2) 0", borderBottom: "var(--border-hairline)" }}>
                  <div style={{ fontFamily: "var(--font-mono)", fontSize: "var(--text-meta-size)", letterSpacing: "var(--text-meta-tracking)", color: "var(--color-text-secondary)", flexShrink: 0 }}>{new Date(t.date).toLocaleDateString()}</div>
                  <div style={{ fontSize: "var(--text-eyebrow-size)", color: "var(--color-text-muted)", textAlign: "right" }}>
                    <span style={{ color: "var(--color-text-primary)", fontWeight: 600 }}>{t.heaviestLoad} kg</span> · e1RM {t.best1RM}
                    <div>{t.sets.slice().sort((a, b) => a.setNumber - b.setNumber).map((s) => `${s.reps}×${s.load}${s.rpe ? `@${s.rpe}` : ""}`).join("  ·  ")}</div>
                  </div>
                </div>
              ))}
            </Card>
          </>
        )}
      </div>
    </div>
  );
}

/** Inline SVG line chart: heaviest load per session over time, with a dashed PB line. */
function WeightChart({ timeline, pbLoad }: { timeline: ExercisePoint[]; pbLoad: number }) {
  if (timeline.length === 0) return <p style={muted}>No data yet.</p>;

  const W = 340, H = 180, padL = 40, padR = 14, padT = 14, padB = 26;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const n = timeline.length;
  const yMax = Math.max(pbLoad * 1.08, 1);

  const x = (i: number) => padL + (n <= 1 ? plotW / 2 : (i / (n - 1)) * plotW);
  const y = (load: number) => padT + plotH - (load / yMax) * plotH;
  const pbY = y(pbLoad);

  const linePoints = timeline.map((t, i) => `${x(i)},${y(t.heaviestLoad)}`).join(" ");
  const first = new Date(timeline[0].date).toLocaleDateString(undefined, { day: "numeric", month: "short" });
  const last = new Date(timeline[n - 1].date).toLocaleDateString(undefined, { day: "numeric", month: "short" });

  /* currentColor is not used here because the SVG sits on a Bone card and the
     series must stay Ochre regardless of inherited text colour. */
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: "block", overflow: "visible" }} role="img" aria-label="Heaviest load per session over time">
      {/* axes */}
      <line x1={padL} y1={padT} x2={padL} y2={padT + plotH} stroke="var(--color-border-default)" strokeWidth={1} />
      <line x1={padL} y1={padT + plotH} x2={W - padR} y2={padT + plotH} stroke="var(--color-border-default)" strokeWidth={1} />

      {/* PB reference line */}
      <line x1={padL} y1={pbY} x2={W - padR} y2={pbY} stroke="var(--color-status-success)" strokeWidth={1.5} strokeDasharray="4 3" />
      <text x={W - padR} y={pbY - 4} textAnchor="end" fontSize="9" fontFamily="var(--font-mono)" fill="var(--color-status-success)">PB {pbLoad} kg</text>

      {/* y ticks: 0 and PB */}
      <text x={padL - 6} y={padT + plotH} textAnchor="end" fontSize="9" fontFamily="var(--font-mono)" fill="var(--color-text-muted)">0</text>
      <text x={padL - 6} y={y(pbLoad) + 3} textAnchor="end" fontSize="9" fontFamily="var(--font-mono)" fill="var(--color-text-muted)">{pbLoad}</text>

      {/* series */}
      {n > 1 && <polyline points={linePoints} fill="none" stroke="var(--color-brand-primary)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />}
      {timeline.map((t, i) => (
        <circle key={t.date} cx={x(i)} cy={y(t.heaviestLoad)} r={3} fill="var(--color-brand-primary)" />
      ))}

      {/* x labels */}
      <text x={padL} y={H - 6} textAnchor="start" fontSize="9" fontFamily="var(--font-mono)" fill="var(--color-text-muted)">{first}</text>
      {n > 1 && <text x={W - padR} y={H - 6} textAnchor="end" fontSize="9" fontFamily="var(--font-mono)" fill="var(--color-text-muted)">{last}</text>}
    </svg>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <Card tone="surface" padding="var(--space-3)" style={{ textAlign: "center" }}>
      <div style={eyebrow}>{label}</div>
      <div style={{ fontFamily: "var(--font-display)", fontSize: "28px", fontWeight: 700, color: "var(--color-brand-primary)", marginTop: "var(--space-1)", lineHeight: 1.1 }}>{value}</div>
    </Card>
  );
}

const muted: React.CSSProperties = { color: "var(--color-text-muted)", fontSize: "var(--text-body-sm-size)" };
const eyebrow: React.CSSProperties = { fontFamily: "var(--font-mono)", fontSize: "var(--text-meta-size)", letterSpacing: "var(--text-meta-tracking)", color: "var(--color-text-muted)" };

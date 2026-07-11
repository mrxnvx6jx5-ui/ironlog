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
    <div style={{ minHeight: "100vh", background: "#f9fafb", fontFamily: "system-ui, sans-serif" }}>
      <div style={{ background: "#fff", borderBottom: "1px solid #e5e7eb", padding: "16px 20px", display: "flex", alignItems: "center", gap: "12px" }}>
        <button onClick={() => router.push("/history")} style={ghost}>← Back</button>
        <h1 style={{ color: "#111827", fontSize: "16px", fontWeight: 600 }}>{name}</h1>
      </div>

      <div style={{ maxWidth: "720px", margin: "0 auto", padding: "24px 20px 80px" }}>
        {loading ? (
          <p style={{ color: "#9ca3af", fontSize: "14px" }}>Loading…</p>
        ) : !pb ? (
          <p style={{ color: "#9ca3af", fontSize: "14px" }}>No history recorded for this exercise yet.</p>
        ) : (
          <>
            {/* PB cards */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "10px", marginBottom: "10px" }}>
              <Stat label="Heaviest" value={`${pb.heaviestLoad} kg`} />
              <Stat label="Est. 1RM" value={`${pb.best1RM} kg`} />
              <Stat label="Est. 3RM" value={`${pb.best3RM} kg`} />
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: "10px", marginBottom: "12px" }}>
              <Stat label="Lifts recorded" value={String(liftsRecorded)} />
              <Stat label="Avg lift weight" value={`${avgLoad} kg`} />
            </div>

            <div style={card}>
              <div style={{ fontSize: "13px", color: "#6b7280" }}>Last session</div>
              <div style={{ fontSize: "15px", color: "#111827", marginTop: "4px" }}>
                {pb.lastHeaviest} kg — <strong style={{ color: pb.lastPercentOfPB >= 100 ? "#16a34a" : "#F28500" }}>{pb.lastPercentOfPB}%</strong> of your heaviest
                {pb.lastDate ? ` · ${new Date(pb.lastDate).toLocaleDateString()}` : ""}
              </div>
            </div>

            {/* Weight-over-time chart with the PB reference line */}
            <h2 style={{ fontSize: "13px", color: "#6b7280", margin: "24px 0 10px" }}>Weight over time ({timeline.length} session{timeline.length === 1 ? "" : "s"})</h2>
            <div style={card}>
              <WeightChart timeline={timeline} pbLoad={pb.heaviestLoad} />
            </div>

            {/* Per-session detail */}
            <div style={{ ...card, marginTop: "10px" }}>
              {timeline.slice().reverse().map((t) => (
                <div key={t.date} style={{ display: "flex", justifyContent: "space-between", gap: "12px", padding: "8px 0", borderBottom: "1px solid #f3f4f6" }}>
                  <div style={{ fontSize: "12px", color: "#374151", flexShrink: 0 }}>{new Date(t.date).toLocaleDateString()}</div>
                  <div style={{ fontSize: "12px", color: "#9ca3af", textAlign: "right" }}>
                    <span style={{ color: "#111827", fontWeight: 600 }}>{t.heaviestLoad} kg</span> · e1RM {t.best1RM}
                    <div>{t.sets.slice().sort((a, b) => a.setNumber - b.setNumber).map((s) => `${s.reps}×${s.load}${s.rpe ? `@${s.rpe}` : ""}`).join("  ·  ")}</div>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/** Inline SVG line chart: heaviest load per session over time, with a dashed PB line. */
function WeightChart({ timeline, pbLoad }: { timeline: ExercisePoint[]; pbLoad: number }) {
  if (timeline.length === 0) return <p style={{ color: "#9ca3af", fontSize: "13px" }}>No data yet.</p>;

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

  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: "block", overflow: "visible" }} role="img" aria-label="Heaviest load per session over time">
      {/* axes */}
      <line x1={padL} y1={padT} x2={padL} y2={padT + plotH} stroke="#e5e7eb" strokeWidth={1} />
      <line x1={padL} y1={padT + plotH} x2={W - padR} y2={padT + plotH} stroke="#e5e7eb" strokeWidth={1} />

      {/* PB reference line */}
      <line x1={padL} y1={pbY} x2={W - padR} y2={pbY} stroke="#16a34a" strokeWidth={1.5} strokeDasharray="4 3" />
      <text x={W - padR} y={pbY - 4} textAnchor="end" fontSize="9" fill="#16a34a">PB {pbLoad} kg</text>

      {/* y ticks: 0 and PB */}
      <text x={padL - 6} y={padT + plotH} textAnchor="end" fontSize="9" fill="#9ca3af">0</text>
      <text x={padL - 6} y={y(pbLoad) + 3} textAnchor="end" fontSize="9" fill="#9ca3af">{pbLoad}</text>

      {/* series */}
      {n > 1 && <polyline points={linePoints} fill="none" stroke="#F28500" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />}
      {timeline.map((t, i) => (
        <circle key={t.date} cx={x(i)} cy={y(t.heaviestLoad)} r={3} fill="#F28500" />
      ))}

      {/* x labels */}
      <text x={padL} y={H - 6} textAnchor="start" fontSize="9" fill="#9ca3af">{first}</text>
      {n > 1 && <text x={W - padR} y={H - 6} textAnchor="end" fontSize="9" fill="#9ca3af">{last}</text>}
    </svg>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ ...card, textAlign: "center", marginBottom: 0 }}>
      <div style={{ fontSize: "12px", color: "#6b7280" }}>{label}</div>
      <div style={{ fontSize: "20px", fontWeight: 700, color: "#F28500", marginTop: "4px" }}>{value}</div>
    </div>
  );
}

const card: React.CSSProperties = { background: "#fff", border: "1px solid #e5e7eb", borderRadius: "12px", padding: "16px", marginBottom: "10px" };
const ghost: React.CSSProperties = { background: "transparent", border: "1px solid #e5e7eb", borderRadius: "6px", color: "#6b7280", fontSize: "12px", padding: "6px 12px", cursor: "pointer" };

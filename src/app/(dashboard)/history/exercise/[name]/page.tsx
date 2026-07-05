"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  aggregateExercisePBs,
  exerciseTimeline,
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
  const maxLoad = useMemo(() => Math.max(...timeline.map((t) => t.heaviestLoad), 1), [timeline]);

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
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "10px", marginBottom: "12px" }}>
              <Stat label="Heaviest" value={`${pb.heaviestLoad} kg`} />
              <Stat label="Est. 1RM" value={`${pb.best1RM} kg`} />
              <Stat label="Est. 3RM" value={`${pb.best3RM} kg`} />
            </div>
            <div style={card}>
              <div style={{ fontSize: "13px", color: "#6b7280" }}>Last session</div>
              <div style={{ fontSize: "15px", color: "#111827", marginTop: "4px" }}>
                {pb.lastHeaviest} kg — <strong style={{ color: pb.lastPercentOfPB >= 100 ? "#16a34a" : "#F28500" }}>{pb.lastPercentOfPB}%</strong> of your heaviest
                {pb.lastDate ? ` · ${new Date(pb.lastDate).toLocaleDateString()}` : ""}
              </div>
            </div>

            {/* Timeline */}
            <h2 style={{ fontSize: "13px", color: "#6b7280", margin: "24px 0 10px" }}>Over time ({timeline.length} sessions)</h2>
            <div style={card}>
              {timeline.slice().reverse().map((t) => (
                <div key={t.date} style={{ marginBottom: "12px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: "12px", color: "#374151", marginBottom: "4px" }}>
                    <span>{new Date(t.date).toLocaleDateString()}</span>
                    <span>{t.heaviestLoad} kg · e1RM {t.best1RM}</span>
                  </div>
                  <div style={{ background: "#f3f4f6", borderRadius: "4px", height: "10px", overflow: "hidden" }}>
                    <div style={{ width: `${(t.heaviestLoad / maxLoad) * 100}%`, background: "#F28500", height: "100%" }} />
                  </div>
                  <div style={{ fontSize: "12px", color: "#9ca3af", marginTop: "3px" }}>
                    {t.sets.slice().sort((a, b) => a.setNumber - b.setNumber).map((s) => `${s.reps}×${s.load}${s.rpe ? `@${s.rpe}` : ""}`).join("  ·  ")}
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

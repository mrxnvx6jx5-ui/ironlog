"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { aggregateExercisePBs, type HistoryWorkout } from "@/lib/history/stats";

export default function PersonalBestsPage() {
  const router = useRouter();
  const [workouts, setWorkouts] = useState<HistoryWorkout[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/history")
      .then((res) => { if (res.status === 401) { router.push("/login"); return null; } return res.json(); })
      .then((data) => { if (data?.workouts) setWorkouts(data.workouts); setLoading(false); })
      .catch(() => setLoading(false));
  }, [router]);

  const pbs = useMemo(() => aggregateExercisePBs(workouts), [workouts]);

  return (
    <div style={{ minHeight: "100vh", background: "#f9fafb", fontFamily: "system-ui, sans-serif" }}>
      <div style={{ background: "#fff", borderBottom: "1px solid #e5e7eb", padding: "16px 20px", display: "flex", alignItems: "center", gap: "12px" }}>
        <button onClick={() => router.push("/history")} style={ghost}>← Back</button>
        <h1 style={{ color: "#111827", fontSize: "16px", fontWeight: 600 }}>Personal bests</h1>
      </div>

      <div style={{ maxWidth: "720px", margin: "0 auto", padding: "24px 20px 80px" }}>
        {loading ? (
          <p style={{ color: "#9ca3af", fontSize: "14px" }}>Loading…</p>
        ) : pbs.length === 0 ? (
          <p style={{ color: "#9ca3af", fontSize: "14px" }}>No workouts logged yet — your personal bests will appear here.</p>
        ) : (
          <div style={{ background: "#fff", border: "1px solid #e5e7eb", borderRadius: "12px", overflow: "hidden" }}>
            <div style={{ ...row, fontWeight: 600, color: "#6b7280", fontSize: "11px", textTransform: "uppercase", letterSpacing: "0.04em" }}>
              <span style={{ flex: 2 }}>Exercise</span>
              <span style={col}>Heaviest</span>
              <span style={col}>1RM</span>
              <span style={col}>3RM</span>
              <span style={col}>Last %</span>
            </div>
            {pbs.map((p) => (
              <div key={p.name} style={row}>
                <button onClick={() => router.push(`/history/exercise/${encodeURIComponent(p.name)}`)}
                  style={{ flex: 2, textAlign: "left", background: "transparent", border: "none", color: "#F28500", fontWeight: 600, fontSize: "13px", cursor: "pointer", padding: 0 }}>
                  {p.name} ↗
                </button>
                <span style={{ ...col, color: "#111827", fontWeight: 600 }}>{p.heaviestLoad}</span>
                <span style={{ ...col, color: "#374151" }}>{p.best1RM}</span>
                <span style={{ ...col, color: "#374151" }}>{p.best3RM}</span>
                <span style={{ ...col, color: p.lastPercentOfPB >= 100 ? "#16a34a" : "#6b7280" }}>{p.lastPercentOfPB}%</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

const row: React.CSSProperties = { display: "flex", alignItems: "center", gap: "8px", padding: "12px 16px", borderBottom: "1px solid #f3f4f6", fontSize: "13px" };
const col: React.CSSProperties = { flex: 1, textAlign: "right" };
const ghost: React.CSSProperties = { background: "transparent", border: "1px solid #e5e7eb", borderRadius: "6px", color: "#6b7280", fontSize: "12px", padding: "6px 12px", cursor: "pointer" };

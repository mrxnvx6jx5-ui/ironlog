"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import AppHeader from "@/components/app/AppHeader";

type Scheduled = { id: string; date: string; sessionId: string; sessionName: string; programName: string | null; completed: boolean };

function dateKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// Curated recovery ideas for days with nothing scheduled. A rotating slice keeps
// it feeling fresh without needing a generation call.
const RECOVERY_TASKS = [
  "10-minute full-body mobility flow",
  "20–30 minute easy walk or light cardio",
  "Foam-roll quads, glutes and upper back",
  "5 minutes of slow breathing or a short meditation",
  "Gentle hip and hamstring stretching",
  "Shoulder and thoracic-spine mobility drills",
  "Prioritise hydration and a protein-rich meal",
  "Wind down early — sleep is where you adapt",
];

export default function TodayPage() {
  const router = useRouter();
  const [scheduled, setScheduled] = useState<Scheduled[]>([]);
  const [loading, setLoading] = useState(true);

  const today = useMemo(() => new Date(), []);
  const todayKey = dateKey(today);

  const load = useCallback(async () => {
    const res = await fetch("/api/schedule");
    if (res.status === 401) { router.push("/login"); return; }
    const data = await res.json().catch(() => ({}));
    setScheduled(data.scheduled ?? []);
    setLoading(false);
  }, [router]);

  useEffect(() => { load(); }, [load]);

  const todaysSessions = useMemo(
    () => scheduled.filter((s) => s.date === todayKey),
    [scheduled, todayKey],
  );

  // A stable daily rotation through the recovery tasks.
  const recoveryToday = useMemo(() => {
    const dayIndex = Math.floor(today.getTime() / 86400000);
    return [0, 1, 2].map((i) => RECOVERY_TASKS[(dayIndex + i) % RECOVERY_TASKS.length]);
  }, [today]);

  const dateLabel = today.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });

  return (
    <div style={{ minHeight: "100vh", background: "#f9fafb", fontFamily: "system-ui, sans-serif" }}>
      <AppHeader />
      <div style={{ maxWidth: "620px", margin: "0 auto", padding: "24px 20px 80px" }}>
        <div style={{ fontSize: "12px", color: "#9ca3af", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "2px" }}>Today</div>
        <h1 style={{ fontSize: "22px", fontWeight: 700, color: "#111827", marginBottom: "20px" }}>{dateLabel}</h1>

        {loading ? (
          <p style={{ color: "#9ca3af", fontSize: "14px" }}>Loading…</p>
        ) : todaysSessions.length > 0 ? (
          <>
            <p style={{ color: "#6b7280", fontSize: "13px", marginBottom: "12px" }}>
              {todaysSessions.length === 1 ? "You have a session scheduled." : `You have ${todaysSessions.length} sessions scheduled.`}
            </p>
            {todaysSessions.map((s) => (
              <div key={s.id} style={{ ...card, display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", opacity: s.completed ? 0.72 : 1 }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                    <div style={{ fontSize: "16px", fontWeight: 600, color: s.completed ? "#6b7280" : "#111827", textDecoration: s.completed ? "line-through" : "none" }}>{s.sessionName}</div>
                    {s.completed && <span style={completedBadge}>✓ Completed</span>}
                  </div>
                  {s.programName && <div style={{ fontSize: "12px", color: "#9ca3af" }}>{s.programName}</div>}
                </div>
                <div style={{ display: "flex", gap: "8px", alignItems: "center", flexShrink: 0 }}>
                  {s.completed ? (
                    <button onClick={() => router.push(`/log?sessionId=${s.sessionId}`)} style={ghost}>↻ Redo</button>
                  ) : (
                    <>
                      <a href={`/api/schedule/${s.id}/ics`} download title="Add this session to your calendar" style={{ ...ghost, textDecoration: "none", display: "inline-flex", alignItems: "center", whiteSpace: "nowrap" }}>📅 Add to calendar</a>
                      <button onClick={() => router.push(`/log?sessionId=${s.sessionId}`)} style={primary}>Start</button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </>
        ) : (
          <div style={card}>
            <div style={{ fontSize: "17px", fontWeight: 600, color: "#111827", marginBottom: "6px" }}>Rest &amp; recovery day 🌱</div>
            <p style={{ color: "#6b7280", fontSize: "13px", lineHeight: 1.6, marginBottom: "16px" }}>
              Nothing scheduled today. Recovery is when your training actually pays off — try one of these:
            </p>
            <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginBottom: "18px" }}>
              {recoveryToday.map((t) => (
                <div key={t} style={{ display: "flex", gap: "10px", alignItems: "center", background: "#f8f9fa", border: "1px solid #eef0f2", borderRadius: "8px", padding: "12px 14px" }}>
                  <span style={{ color: "#F28500", fontSize: "14px" }}>•</span>
                  <span style={{ color: "#374151", fontSize: "14px" }}>{t}</span>
                </div>
              ))}
            </div>
            <div style={{ display: "flex", gap: "8px" }}>
              <button onClick={() => router.push("/programs")} style={primary}>Plan your week</button>
              <button onClick={() => router.push("/generate")} style={ghost}>New program</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

const card: React.CSSProperties = { background: "#fff", border: "1px solid #e5e7eb", borderRadius: "12px", padding: "16px", marginBottom: "12px" };
const primary: React.CSSProperties = { background: "#F28500", color: "#fff", border: "none", borderRadius: "8px", fontSize: "13px", fontWeight: 600, padding: "10px 18px", cursor: "pointer", flexShrink: 0 };
const ghost: React.CSSProperties = { background: "transparent", border: "1px solid #e5e7eb", borderRadius: "8px", color: "#6b7280", fontSize: "13px", fontWeight: 600, padding: "10px 16px", cursor: "pointer" };
const completedBadge: React.CSSProperties = { fontSize: "10px", fontWeight: 700, color: "#16a34a", border: "1px solid #16a34a", borderRadius: "4px", padding: "1px 6px", textTransform: "uppercase", letterSpacing: "0.04em", whiteSpace: "nowrap" };

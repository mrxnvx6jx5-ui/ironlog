"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { HistoryWorkout } from "@/lib/history/stats";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function dayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function heatColor(count: number): string {
  if (count <= 0) return "#f3f4f6";
  if (count === 1) return "#ffd9a8";
  if (count === 2) return "#ffb254";
  if (count === 3) return "#F28500";
  return "#c25e00";
}

function csvCell(v: string | number | null): string {
  const s = v == null ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export default function HistoryPage() {
  const router = useRouter();
  const [workouts, setWorkouts] = useState<HistoryWorkout[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const now = useMemo(() => new Date(), []);
  const [view, setView] = useState<{ y: number; m: number }>({ y: now.getFullYear(), m: now.getMonth() });
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [openWorkout, setOpenWorkout] = useState<string | null>(null);

  const [confirmText, setConfirmText] = useState("");
  const [showDelete, setShowDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    fetch("/api/history")
      .then((res) => {
        if (res.status === 401) { router.push("/login"); return null; }
        return res.json();
      })
      .then((data) => {
        if (data?.workouts) setWorkouts(data.workouts);
        setLoading(false);
      })
      .catch(() => { setError("Could not load your history."); setLoading(false); });
  }, [router]);

  // date-key -> workouts on that local day
  const byDay = useMemo(() => {
    const m = new Map<string, HistoryWorkout[]>();
    for (const w of workouts) {
      const k = dayKey(new Date(w.date));
      const arr = m.get(k) ?? [];
      arr.push(w);
      m.set(k, arr);
    }
    return m;
  }, [workouts]);

  const cells = useMemo(() => {
    const first = new Date(view.y, view.m, 1);
    const daysInMonth = new Date(view.y, view.m + 1, 0).getDate();
    const lead = first.getDay(); // 0=Sun
    const out: (Date | null)[] = [];
    for (let i = 0; i < lead; i++) out.push(null);
    for (let d = 1; d <= daysInMonth; d++) out.push(new Date(view.y, view.m, d));
    return out;
  }, [view]);

  function shiftMonth(delta: number) {
    setSelectedDay(null);
    setOpenWorkout(null);
    setView((v) => {
      const d = new Date(v.y, v.m + delta, 1);
      return { y: d.getFullYear(), m: d.getMonth() };
    });
  }

  function exportCsv() {
    const header = ["date", "session", "exercise", "set", "reps", "load", "rpe"];
    const rows = [header.join(",")];
    for (const w of [...workouts].reverse()) {
      // Local timestamp (YYYY-MM-DD HH:mm), not UTC, to match what the user sees.
      const dt = new Date(w.date);
      const p = (n: number) => String(n).padStart(2, "0");
      const d = `${dt.getFullYear()}-${p(dt.getMonth() + 1)}-${p(dt.getDate())} ${p(dt.getHours())}:${p(dt.getMinutes())}`;
      for (const s of w.sets) {
        rows.push([d, w.sessionName ?? "", s.exerciseName, s.setNumber, s.reps, s.load, s.rpe ?? ""].map(csvCell).join(","));
      }
    }
    const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ironlog-workouts-${dayKey(new Date())}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function deleteAll() {
    setDeleting(true);
    setError(null);
    const res = await fetch("/api/history", { method: "DELETE" });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setError(d.error || "Could not delete history.");
      setDeleting(false);
      return;
    }
    setWorkouts([]);
    setSelectedDay(null);
    setOpenWorkout(null);
    setShowDelete(false);
    setConfirmText("");
    setDeleting(false);
  }

  const dayWorkouts = selectedDay ? byDay.get(selectedDay) ?? [] : [];

  return (
    <div style={{ minHeight: "100vh", background: "#f9fafb", fontFamily: "system-ui, sans-serif" }}>
      <div style={{ background: "#fff", borderBottom: "1px solid #e5e7eb", padding: "16px 20px", display: "flex", alignItems: "center", gap: "12px" }}>
        <button onClick={() => router.push("/programs")} style={ghost}>← Back</button>
        <h1 style={{ color: "#111827", fontSize: "16px", fontWeight: 600 }}>Workout history</h1>
        <div style={{ marginLeft: "auto", display: "flex", gap: "8px" }}>
          <button onClick={() => router.push("/history/pbs")} style={ghost}>Personal bests</button>
          <button onClick={exportCsv} disabled={workouts.length === 0} style={ghost}>Export CSV</button>
        </div>
      </div>

      <div style={{ maxWidth: "720px", margin: "0 auto", padding: "24px 20px 80px" }}>
        {error && <div style={errorBox}>{error}</div>}

        {loading ? (
          <p style={{ color: "#9ca3af", fontSize: "14px" }}>Loading…</p>
        ) : (
          <>
            {/* Calendar */}
            <div style={{ ...card, maxWidth: "340px", margin: "0 auto 10px" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "12px" }}>
                <button onClick={() => shiftMonth(-1)} style={ghost}>←</button>
                <strong style={{ fontSize: "14px", color: "#111827" }}>{MONTHS[view.m]} {view.y}</strong>
                <button onClick={() => shiftMonth(1)} style={ghost}>→</button>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: "4px" }}>
                {WEEKDAYS.map((d) => (
                  <div key={d} style={{ textAlign: "center", fontSize: "10px", color: "#9ca3af", fontWeight: 600 }}>{d}</div>
                ))}
                {cells.map((d, i) => {
                  if (!d) return <div key={`e${i}`} />;
                  const k = dayKey(d);
                  const count = byDay.get(k)?.length ?? 0;
                  const isSel = selectedDay === k;
                  return (
                    <button
                      key={k}
                      onClick={() => { setSelectedDay(k); setOpenWorkout(null); }}
                      title={`${count} workout${count === 1 ? "" : "s"}`}
                      style={{
                        aspectRatio: "1", borderRadius: "6px", cursor: "pointer",
                        background: heatColor(count),
                        border: isSel ? "2px solid #111827" : "1px solid #e5e7eb",
                        color: count >= 3 ? "#fff" : "#6b7280", fontSize: "11px",
                        display: "flex", alignItems: "center", justifyContent: "center",
                      }}
                    >
                      {d.getDate()}
                    </button>
                  );
                })}
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "6px", marginTop: "14px", fontSize: "10px", color: "#9ca3af" }}>
                <span>Less</span>
                {[0, 1, 2, 3, 4].map((c) => (
                  <span key={c} style={{ width: "12px", height: "12px", borderRadius: "3px", background: heatColor(c), border: "1px solid #e5e7eb" }} />
                ))}
                <span>More</span>
              </div>
            </div>

            {/* Selected day workouts */}
            {selectedDay && (
              <div style={{ marginTop: "20px" }}>
                <h2 style={{ fontSize: "13px", color: "#6b7280", marginBottom: "10px" }}>
                  {new Date(selectedDay).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })} — {dayWorkouts.length} workout{dayWorkouts.length === 1 ? "" : "s"}
                </h2>
                {dayWorkouts.length === 0 && <p style={{ color: "#9ca3af", fontSize: "13px" }}>No workouts logged.</p>}
                {dayWorkouts.map((w) => (
                  <div key={w.id} style={card}>
                    <button onClick={() => setOpenWorkout(openWorkout === w.id ? null : w.id)}
                      style={{ display: "flex", justifyContent: "space-between", width: "100%", background: "transparent", border: "none", cursor: "pointer", padding: 0 }}>
                      <span style={{ fontWeight: 600, color: "#111827", fontSize: "14px" }}>{w.sessionName ?? "Workout"}</span>
                      <span style={{ color: "#9ca3af", fontSize: "12px" }}>
                        {new Date(w.date).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} · {w.sets.length} sets {openWorkout === w.id ? "▲" : "▼"}
                      </span>
                    </button>
                    {openWorkout === w.id && (
                      <div style={{ marginTop: "12px" }}>
                        {groupByExercise(w).map((g) => (
                          <div key={g.name} style={{ marginBottom: "10px" }}>
                            <button onClick={() => router.push(`/history/exercise/${encodeURIComponent(g.name)}`)}
                              style={{ background: "transparent", border: "none", color: "#F28500", fontWeight: 600, fontSize: "13px", cursor: "pointer", padding: 0 }}>
                              {g.name} ↗
                            </button>
                            <div style={{ fontSize: "13px", color: "#374151", marginTop: "2px" }}>
                              {g.sets.map((s) => `${s.reps}×${s.load}kg${s.rpe ? ` @${s.rpe}` : ""}`).join("  ·  ")}
                            </div>
                          </div>
                        ))}
                        {w.feedback && (
                          <div style={{ marginTop: "8px", fontSize: "12px", color: "#6b7280", borderTop: "1px solid #f3f4f6", paddingTop: "8px" }}>
                            Energy {w.feedback.energyLevel}/5 · Sleep {w.feedback.sleepQuality}/5 · Soreness {w.feedback.soreness}/5 · Difficulty {w.feedback.perceivedDifficulty}/5
                            {w.feedback.notes ? ` — ${w.feedback.notes}` : ""}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Danger zone */}
            <div style={{ marginTop: "40px", border: "1px solid rgba(220,38,38,0.25)", borderRadius: "12px", padding: "20px" }}>
              <h2 style={{ fontSize: "14px", fontWeight: 600, color: "#dc2626", marginBottom: "6px" }}>Delete all workout history</h2>
              <p style={{ fontSize: "13px", color: "#6b7280", marginBottom: "12px" }}>
                Permanently removes every logged workout, set, and feedback entry. Your programs and preferences are kept. This can&apos;t be undone.
              </p>
              {!showDelete ? (
                <button onClick={() => setShowDelete(true)} style={dangerBtn}>Delete all data</button>
              ) : (
                <div>
                  <p style={{ fontSize: "13px", color: "#111827", marginBottom: "8px" }}>
                    Type <strong>DELETE</strong> to confirm:
                  </p>
                  <input value={confirmText} onChange={(e) => setConfirmText(e.target.value)} placeholder="DELETE"
                    style={{ padding: "10px 12px", border: "1px solid #d1d5db", borderRadius: "8px", fontSize: "14px", marginRight: "8px" }} />
                  <button onClick={deleteAll} disabled={confirmText !== "DELETE" || deleting}
                    style={{ ...dangerBtn, opacity: confirmText !== "DELETE" || deleting ? 0.5 : 1, cursor: confirmText !== "DELETE" || deleting ? "not-allowed" : "pointer" }}>
                    {deleting ? "Deleting…" : "Permanently delete"}
                  </button>
                  <button onClick={() => { setShowDelete(false); setConfirmText(""); }} style={{ ...ghost, marginLeft: "8px" }}>Cancel</button>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function groupByExercise(w: HistoryWorkout): { name: string; sets: HistoryWorkout["sets"] }[] {
  const m = new Map<string, HistoryWorkout["sets"]>();
  for (const s of w.sets) {
    const arr = m.get(s.exerciseName) ?? [];
    arr.push(s);
    m.set(s.exerciseName, arr);
  }
  return Array.from(m.entries()).map(([name, sets]) => ({ name, sets: sets.sort((a, b) => a.setNumber - b.setNumber) }));
}

const card: React.CSSProperties = { background: "#fff", border: "1px solid #e5e7eb", borderRadius: "12px", padding: "18px", marginBottom: "10px" };
const ghost: React.CSSProperties = { background: "transparent", border: "1px solid #e5e7eb", borderRadius: "6px", color: "#6b7280", fontSize: "12px", padding: "6px 12px", cursor: "pointer" };
const dangerBtn: React.CSSProperties = { background: "#dc2626", color: "#fff", border: "none", borderRadius: "8px", padding: "10px 16px", fontSize: "13px", fontWeight: 600, cursor: "pointer" };
const errorBox: React.CSSProperties = { background: "rgba(220,38,38,0.08)", border: "1px solid rgba(220,38,38,0.25)", borderRadius: "6px", padding: "12px 14px", color: "#dc2626", fontSize: "13px", marginBottom: "16px" };

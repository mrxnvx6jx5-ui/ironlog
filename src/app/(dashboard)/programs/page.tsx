"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import AppHeader from "@/components/app/AppHeader";

type Scheduled = { id: string; date: string; sessionId: string; sessionName: string; programName: string | null; completed: boolean };
type PickSession = { id: string; name: string; programName: string };
type ProgramApi = { id: string; name: string; isActive: boolean; isArchived: boolean; sessions: { id: string; name: string }[] };
type SessionTarget = { id: string; name: string };

const DAYNAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function dateKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function startOfWeek(d: Date): Date {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const diff = (x.getDay() + 6) % 7; // days since Monday
  x.setDate(x.getDate() - diff);
  return x;
}
function addDays(d: Date, n: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

export default function CalendarPage() {
  const router = useRouter();
  const [scheduled, setScheduled] = useState<Scheduled[]>([]);
  const [sessions, setSessions] = useState<PickSession[]>([]);
  const [sessionTarget, setSessionTarget] = useState<SessionTarget | null>(null);
  const [hasProgram, setHasProgram] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const today = useMemo(() => new Date(), []);
  const [weekStart, setWeekStart] = useState<Date>(() => startOfWeek(new Date()));
  const [addingDate, setAddingDate] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [creatingSession, setCreatingSession] = useState(false);
  const [newSessionName, setNewSessionName] = useState("");

  const load = useCallback(async () => {
    const [schedRes, progRes] = await Promise.all([fetch("/api/schedule"), fetch("/api/programs")]);
    if (schedRes.status === 401 || progRes.status === 401) { router.push("/login"); return; }
    const schedData = await schedRes.json().catch(() => ({}));
    const progData = await progRes.json().catch(() => []);
    setScheduled(schedData.scheduled ?? []);
    const live: ProgramApi[] = (Array.isArray(progData) ? progData : []).filter((p: ProgramApi) => !p.isArchived);
    const picks: PickSession[] = live
      .flatMap((p: ProgramApi) => (p.sessions ?? []).map((s) => ({ id: s.id, name: s.name, programName: p.name })));
    setSessions(picks);
    setHasProgram(live.length > 0);
    // New sessions are created in the active program (or the only live one).
    const target = live.find((p) => p.isActive) ?? (live.length === 1 ? live[0] : null);
    setSessionTarget(target ? { id: target.id, name: target.name } : null);
    setLoading(false);
  }, [router]);

  useEffect(() => { load(); }, [load]);

  const byDate = useMemo(() => {
    const m = new Map<string, Scheduled[]>();
    for (const s of scheduled) {
      const arr = m.get(s.date) ?? [];
      arr.push(s);
      m.set(s.date, arr);
    }
    return m;
  }, [scheduled]);

  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)), [weekStart]);
  const todayKey = dateKey(today);

  const upNext = useMemo(() => {
    return [...scheduled]
      .filter((s) => s.date >= todayKey && !s.completed)
      .sort((a, b) => (a.date < b.date ? -1 : 1))[0] ?? null;
  }, [scheduled, todayKey]);

  async function addSession(sessionId: string, date: string) {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/schedule", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, date }),
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setError(d.error || "Could not schedule session.");
      setBusy(false);
      return;
    }
    setAddingDate(null);
    setBusy(false);
    await load();
  }

  // Move a scheduled session to an adjacent day, clamped inside the shown week.
  async function moveSession(s: Scheduled, delta: -1 | 1) {
    const cur = new Date(s.date + "T00:00:00");
    const target = addDays(cur, delta);
    const minKey = dateKey(weekStart);
    const maxKey = dateKey(addDays(weekStart, 6));
    const targetKey = dateKey(target);
    if (targetKey < minKey || targetKey > maxKey) return;

    setBusy(true);
    setError(null);
    const res = await fetch("/api/schedule", {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: s.id, date: targetKey }),
    });
    setBusy(false);
    if (res.ok) {
      setScheduled((prev) => prev.map((x) => (x.id === s.id ? { ...x, date: targetKey } : x)));
    } else {
      const d = await res.json().catch(() => ({}));
      setError(d.error || "Could not move session.");
    }
  }

  async function createSession(e: React.FormEvent) {
    e.preventDefault();
    if (!sessionTarget || !newSessionName.trim()) return;
    setBusy(true);
    setError(null);
    const res = await fetch("/api/sessions", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ programId: sessionTarget.id, name: newSessionName.trim() }),
    });
    setBusy(false);
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setError(d.error || "Could not create session.");
      return;
    }
    setNewSessionName("");
    setCreatingSession(false);
    await load();
  }

  const weekLabel = `${days[0].toLocaleDateString(undefined, { day: "numeric", month: "short" })} – ${days[6].toLocaleDateString(undefined, { day: "numeric", month: "short" })}`;
  const thisWeekStart = startOfWeek(today);
  const isThisWeek = dateKey(weekStart) === dateKey(thisWeekStart);
  const isNextWeek = dateKey(weekStart) === dateKey(addDays(thisWeekStart, 7));

  return (
    <div style={{ minHeight: "100vh", background: "#f9fafb", fontFamily: "system-ui, sans-serif" }}>
      <AppHeader />

      <div style={{ maxWidth: "760px", margin: "0 auto", padding: "24px 20px 80px" }}>
        {error && <div style={errorBox}>{error}</div>}

        {loading ? (
          <p style={{ color: "#9ca3af", fontSize: "14px" }}>Loading…</p>
        ) : !hasProgram ? (
          <div style={card}>
            <p style={{ color: "#374151", fontSize: "14px", marginBottom: "12px" }}>You don&apos;t have any programs yet. Create one to start planning your week.</p>
            <button onClick={() => router.push("/programs/manage")} style={primary}>Manage programs</button>
          </div>
        ) : (
          <>
            {upNext && (
              <div style={{ ...card, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <div style={{ fontSize: "12px", color: "#6b7280" }}>Up next</div>
                  <div style={{ fontSize: "15px", fontWeight: 600, color: "#111827" }}>
                    {upNext.sessionName}
                    <span style={{ color: "#9ca3af", fontWeight: 400 }}> · {new Date(upNext.date + "T00:00:00").toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "short" })}</span>
                  </div>
                </div>
                <button onClick={() => router.push(`/log?sessionId=${upNext.sessionId}`)} style={primary}>Start</button>
              </div>
            )}

            {/* Week nav */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", margin: "8px 0 14px" }}>
              <button onClick={() => setWeekStart((w) => addDays(w, -7))} style={ghost}>← Prev</button>
              <div style={{ textAlign: "center" }}>
                <strong style={{ fontSize: "15px", color: "#111827" }}>{isThisWeek ? "This week" : isNextWeek ? "Next week" : weekLabel}</strong>
                <div style={{ fontSize: "12px", color: "#9ca3af" }}>{weekLabel}</div>
              </div>
              <button onClick={() => setWeekStart((w) => addDays(w, 7))} style={ghost}>Next →</button>
            </div>
            <div style={{ display: "flex", gap: "8px", marginBottom: "16px", alignItems: "center" }}>
              <button onClick={() => setWeekStart(startOfWeek(today))} style={isThisWeek ? primarySm : ghost}>This week</button>
              <button onClick={() => setWeekStart(addDays(thisWeekStart, 7))} style={isNextWeek ? primarySm : ghost}>Next week</button>
              {scheduled.length > 0 && (
                <a
                  href="/api/schedule/ics"
                  download
                  title="Download every scheduled session as one calendar file and import it into Apple, Google or Outlook"
                  style={{ ...ghost, marginLeft: "auto", textDecoration: "none", display: "inline-flex", alignItems: "center", gap: "4px", whiteSpace: "nowrap" }}
                >
                  📅 Download all
                </a>
              )}
            </div>

            {/* Create a new session in the active program */}
            <div style={{ marginBottom: "16px" }}>
              {creatingSession ? (
                <form onSubmit={createSession} style={{ ...card, marginBottom: 0 }}>
                  <div style={{ fontSize: "12px", color: "#6b7280", marginBottom: "8px" }}>
                    New session{sessionTarget ? ` in ${sessionTarget.name}` : ""}
                  </div>
                  <input value={newSessionName} onChange={(e) => setNewSessionName(e.target.value)}
                    placeholder="e.g. Day 1 – Push" autoFocus
                    style={{ width: "100%", padding: "10px 12px", border: "1px solid #d1d5db", borderRadius: "8px", fontSize: "14px", boxSizing: "border-box", marginBottom: "8px", fontFamily: "inherit" }} />
                  <div style={{ display: "flex", gap: "8px" }}>
                    <button type="submit" disabled={busy || !newSessionName.trim()} style={primarySm}>{busy ? "Creating…" : "Create session"}</button>
                    <button type="button" onClick={() => { setCreatingSession(false); setNewSessionName(""); }} style={ghost}>Cancel</button>
                  </div>
                </form>
              ) : (
                <button onClick={() => setCreatingSession(true)} disabled={!sessionTarget}
                  title={sessionTarget ? "" : "Set an active program first"}
                  style={{ ...ghost, opacity: sessionTarget ? 1 : 0.5, cursor: sessionTarget ? "pointer" : "not-allowed" }}>
                  + New session{sessionTarget ? "" : " (set an active program)"}
                </button>
              )}
            </div>

            {/* Week grid */}
            <div style={{ display: "grid", gridTemplateColumns: "1fr", gap: "8px" }}>
              {days.map((d, i) => {
                const k = dateKey(d);
                const items = byDate.get(k) ?? [];
                const isToday = k === todayKey;
                return (
                  <div key={k} style={{ ...card, marginBottom: 0, border: isToday ? "1px solid #F28500" : "1px solid #e5e7eb" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: items.length || addingDate === k ? "10px" : 0 }}>
                      <div style={{ fontSize: "13px", fontWeight: 600, color: isToday ? "#F28500" : "#111827" }}>
                        {DAYNAMES[i]} {d.getDate()}/{d.getMonth() + 1}{isToday ? " · Today" : ""}
                      </div>
                      <button onClick={() => setAddingDate(addingDate === k ? null : k)} style={ghost}>{addingDate === k ? "Cancel" : "+ Add"}</button>
                    </div>

                    {items.map((s) => (
                      <div key={s.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: "#f8f9fa", border: "1px solid #eef0f2", borderRadius: "8px", padding: "8px 10px", marginBottom: "6px", opacity: s.completed ? 0.72 : 1 }}>
                        {s.completed ? (
                          <div style={{ minWidth: 0 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                              <span style={{ fontSize: "13px", fontWeight: 600, color: "#6b7280", textDecoration: "line-through" }}>{s.sessionName}</span>
                              <span style={completedBadge}>✓ Done</span>
                            </div>
                            {s.programName && <div style={{ fontSize: "11px", color: "#9ca3af" }}>{s.programName}</div>}
                          </div>
                        ) : (
                          <button onClick={() => router.push(`/log?sessionId=${s.sessionId}`)} style={{ background: "transparent", border: "none", textAlign: "left", cursor: "pointer", padding: 0 }}>
                            <div style={{ fontSize: "13px", fontWeight: 600, color: "#111827" }}>{s.sessionName}</div>
                            {s.programName && <div style={{ fontSize: "11px", color: "#9ca3af" }}>{s.programName}</div>}
                          </button>
                        )}
                        <div style={{ display: "flex", gap: "4px", flexShrink: 0 }}>
                          {s.completed && <button onClick={() => router.push(`/log?sessionId=${s.sessionId}`)} title="Redo this session" style={reorderBtn(false)}>↻</button>}
                          <a href={`/api/schedule/${s.id}/ics`} download title="Add to calendar" style={{ ...reorderBtn(false), textDecoration: "none" }}>📅</a>
                          <button onClick={() => moveSession(s, -1)} disabled={busy || i === 0} title="Move to previous day" style={reorderBtn(busy || i === 0)}>↑</button>
                          <button onClick={() => moveSession(s, 1)} disabled={busy || i === 6} title="Move to next day" style={reorderBtn(busy || i === 6)}>↓</button>
                        </div>
                      </div>
                    ))}

                    {addingDate === k && (
                      <div style={{ borderTop: "1px solid #f3f4f6", paddingTop: "8px", marginTop: "4px" }}>
                        <div style={{ fontSize: "12px", color: "#6b7280", marginBottom: "8px" }}>Add a session:</div>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                          {sessions.map((s) => (
                            <button key={s.id} onClick={() => addSession(s.id, k)} disabled={busy} style={chip}>
                              {s.name} <span style={{ color: "#9ca3af" }}>· {s.programName}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

const card: React.CSSProperties = { background: "#fff", border: "1px solid #e5e7eb", borderRadius: "12px", padding: "16px", marginBottom: "12px" };
const ghost: React.CSSProperties = { background: "transparent", border: "1px solid #e5e7eb", borderRadius: "6px", color: "#6b7280", fontSize: "12px", padding: "6px 12px", cursor: "pointer" };
const primary: React.CSSProperties = { background: "#F28500", color: "#fff", border: "none", borderRadius: "8px", fontSize: "13px", fontWeight: 600, padding: "8px 16px", cursor: "pointer" };
const primarySm: React.CSSProperties = { ...primary, padding: "6px 12px", fontSize: "12px" };
const chip: React.CSSProperties = { background: "#fff", border: "1px solid #d1d5db", borderRadius: "999px", padding: "8px 12px", fontSize: "12px", color: "#374151", cursor: "pointer" };
function reorderBtn(disabled: boolean): React.CSSProperties {
  return { background: "#fff", border: "1px solid #d1d5db", borderRadius: "6px", color: disabled ? "#d1d5db" : "#6b7280", width: "26px", height: "26px", fontSize: "13px", lineHeight: 1, cursor: disabled ? "not-allowed" : "pointer", display: "flex", alignItems: "center", justifyContent: "center", padding: 0 };
}
const errorBox: React.CSSProperties = { background: "rgba(220,38,38,0.08)", border: "1px solid rgba(220,38,38,0.25)", borderRadius: "6px", padding: "12px 14px", color: "#dc2626", fontSize: "13px", marginBottom: "16px" };
const completedBadge: React.CSSProperties = { fontSize: "9px", fontWeight: 700, color: "#16a34a", border: "1px solid #16a34a", borderRadius: "4px", padding: "1px 5px", textTransform: "uppercase", letterSpacing: "0.04em", whiteSpace: "nowrap" };

"use client";

import { useState, useEffect } from "react";
import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";

type Exercise = { id: string; name: string; sets: number; reps: string; loadTarget: number | null; order: number; };
type Session = { id: string; name: string; dayOfWeek: number | null; order: number; exercises: Exercise[]; };
type Program = { id: string; name: string; description: string | null; goal: string | null; isActive: boolean; createdAt: string; sessions: Session[]; };

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export default function ProgramsPage() {
  const [programs, setPrograms] = useState<Program[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Program | null>(null);
  const [showProgramForm, setShowProgramForm] = useState(false);
  const [showSessionForm, setShowSessionForm] = useState(false);
  const [showExerciseForm, setShowExerciseForm] = useState<string | null>(null);
  const [programName, setProgramName] = useState("");
  const [programGoal, setProgramGoal] = useState("");
  const [sessionName, setSessionName] = useState("");
  const [exName, setExName] = useState("");
  const [exSets, setExSets] = useState("3");
  const [exReps, setExReps] = useState("8-10");
  const [exLoad, setExLoad] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const supabase = createClient();

  useEffect(() => { fetchPrograms(); }, []);

  async function fetchPrograms() {
    setLoading(true);
    const res = await fetch("/api/programs");
    if (res.status === 401) { router.push("/login"); return; }
    const data = await res.json();
    const list = Array.isArray(data) ? data : [];
    setPrograms(list);
    if (selected) {
      const updated = list.find((p: Program) => p.id === selected.id);
      if (updated) setSelected(updated);
    }
    setLoading(false);
  }

  async function createProgram(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true); setError(null);
    const res = await fetch("/api/programs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: programName.trim(), goal: programGoal.trim() || undefined }),
    });
    if (res.ok) {
      setProgramName(""); setProgramGoal(""); setShowProgramForm(false);
      await fetchPrograms();
    } else {
      const d = await res.json(); setError(d.error || "Failed to create program");
    }
    setSaving(false);
  }

  async function createSession(e: React.FormEvent) {
    e.preventDefault();
    if (!selected) return;
    setSaving(true); setError(null);
    const res = await fetch("/api/sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ programId: selected.id, name: sessionName.trim() }),
    });
    if (res.ok) {
      setSessionName(""); setShowSessionForm(false);
      await fetchPrograms();
    } else {
      const d = await res.json(); setError(d.error || "Failed to create session");
    }
    setSaving(false);
  }

  async function createExercise(e: React.FormEvent, sessionId: string) {
    e.preventDefault();
    setSaving(true); setError(null);
    const res = await fetch("/api/workouts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId,
        name: exName.trim(),
        sets: parseInt(exSets),
        reps: exReps.trim(),
        loadTarget: exLoad ? parseFloat(exLoad) : undefined,
      }),
    });
    if (res.ok) {
      setExName(""); setExSets("3"); setExReps("8-10"); setExLoad("");
      setShowExerciseForm(null);
      await fetchPrograms();
    } else {
      const d = await res.json(); setError(d.error || "Failed to add exercise");
    }
    setSaving(false);
  }

  async function handleSignOut() {
    await supabase.auth.signOut();
    router.push("/login");
  }

  const s = {
    card: { background: "#f8f9fa", border: "1px solid #e5e7eb", borderRadius: "8px", padding: "16px 20px", marginBottom: "10px" },
    input: { width: "100%", background: "#fafafa", border: "1px solid #e5e7eb", borderRadius: "6px", color: "#111827", fontSize: "14px", padding: "10px 12px", outline: "none", marginBottom: "8px" },
    btn: { background: "#F28500", color: "#fff", border: "none", borderRadius: "6px", fontSize: "13px", fontWeight: "600" as const, padding: "8px 16px", cursor: "pointer" },
    ghost: { background: "transparent", border: "1px solid #e5e7eb", borderRadius: "6px", fontSize: "12px", color: "#6b7280", padding: "6px 12px", cursor: "pointer" },
    label: { display: "block" as const, color: "#6b7280", fontSize: "11px", textTransform: "uppercase" as const, letterSpacing: "0.06em", marginBottom: "4px" },
  };

  return (
    <div style={{ minHeight: "100vh", background: "#ffffff", fontFamily: "system-ui, sans-serif" }}>
      <div style={{ background: "#ffffff", borderBottom: "1px solid #e5e7eb", padding: "16px 20px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <h1 style={{ color: "#F28500", fontSize: "18px", fontWeight: "600", letterSpacing: "-0.02em", cursor: "pointer" }} onClick={() => setSelected(null)}>IronLog</h1>
        <div style={{ display: "flex", gap: "8px" }}>
          <button onClick={() => router.push("/generate")} style={{ background: "#4169E1", color: "#fff", border: "none", borderRadius: "6px", fontSize: "12px", fontWeight: "600", padding: "6px 14px", cursor: "pointer" }}>AI Coach</button>
          <button onClick={handleSignOut} style={s.ghost}>Sign out</button>
        </div>
      </div>

      <div style={{ padding: "20px", maxWidth: "640px", margin: "0 auto" }}>
        {!selected ? (
          <>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
              <h2 style={{ color: "#111827", fontSize: "16px", fontWeight: "500" }}>Programs</h2>
              <button onClick={() => setShowProgramForm(!showProgramForm)} style={s.btn}>{showProgramForm ? "Cancel" : "+ New"}</button>
            </div>

            {showProgramForm && (
              <form onSubmit={createProgram} style={{ ...s.card, marginBottom: "16px" }}>
                <label style={s.label}>Program name *</label>
                <input value={programName} onChange={e => setProgramName(e.target.value)} placeholder="e.g. 5/3/1 Block A" required style={s.input} />
                <label style={s.label}>Goal</label>
                <input value={programGoal} onChange={e => setProgramGoal(e.target.value)} placeholder="e.g. Build strength" style={s.input} />
                {error && <p style={{ color: "#dc2626", fontSize: "12px", marginBottom: "8px" }}>{error}</p>}
                <button type="submit" disabled={saving} style={{ ...s.btn, width: "100%", padding: "10px" }}>{saving ? "Creating..." : "Create program"}</button>
              </form>
            )}

            {loading ? <p style={{ color: "#9ca3af", textAlign: "center", padding: "40px 0" }}>Loading...</p> : programs.length === 0 ? (
              <p style={{ color: "#9ca3af", textAlign: "center", padding: "40px 0" }}>No programs yet</p>
            ) : programs.map(p => (
              <div key={p.id} onClick={() => setSelected(p)} style={{ ...s.card, cursor: "pointer" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                  <h3 style={{ color: "#111827", fontSize: "15px", fontWeight: "500", marginBottom: "4px" }}>{p.name}</h3>
                  {p.isActive && <span style={{ color: "#F28500", fontSize: "10px", border: "1px solid rgba(242,133,0,0.3)", borderRadius: "3px", padding: "2px 6px" }}>Active</span>}
                </div>
                {p.goal && <p style={{ color: "#6b7280", fontSize: "12px", marginBottom: "4px" }}>🎯 {p.goal}</p>}
                <p style={{ color: "#9ca3af", fontSize: "11px" }}>{p.sessions.length} session{p.sessions.length !== 1 ? "s" : ""} · {p.sessions.reduce((a, s) => a + s.exercises.length, 0)} exercises</p>
              </div>
            ))}
          </>
        ) : (
          <>
            <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "16px" }}>
              <button onClick={() => { setSelected(null); setError(null); }} style={s.ghost}>← Back</button>
              <h2 style={{ color: "#111827", fontSize: "16px", fontWeight: "500" }}>{selected.name}</h2>
            </div>

            {selected.goal && <p style={{ color: "#6b7280", fontSize: "13px", marginBottom: "16px" }}>🎯 {selected.goal}</p>}

            {selected.sessions.map(session => (
              <div key={session.id} style={s.card}>
                <h3 style={{ color: "#111827", fontSize: "14px", fontWeight: "500", marginBottom: "10px" }}>{session.name}</h3>

                {session.exercises.length === 0 ? (
                  <p style={{ color: "#9ca3af", fontSize: "12px", marginBottom: "8px" }}>No exercises yet</p>
                ) : session.exercises.map(ex => (
                  <div key={ex.id} style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", borderBottom: "1px solid #f0f0f0" }}>
                    <span style={{ color: "#374151", fontSize: "13px" }}>{ex.name}</span>
                    <span style={{ color: "#9ca3af", fontSize: "12px" }}>{ex.sets} × {ex.reps}{ex.loadTarget ? ` @ ${ex.loadTarget}kg` : ""}</span>
                  </div>
                ))}
                {session.exercises.length > 0 && (
                  <button
                    onClick={(e) => { e.stopPropagation(); router.push(`/log?sessionId=${session.id}`); }}
                    style={{ ...s.btn, width: "100%", padding: "10px", marginTop: "8px", marginBottom: "4px" }}
                  >
                    Log workout
                  </button>
                )}
                {showExerciseForm === session.id ? (
                  <form onSubmit={e => createExercise(e, session.id)} style={{ marginTop: "10px" }}>
                    <input value={exName} onChange={e => setExName(e.target.value)} placeholder="Exercise name *" required style={s.input} />
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "8px" }}>
                      <div><label style={s.label}>Sets</label><input value={exSets} onChange={e => setExSets(e.target.value)} style={{ ...s.input, marginBottom: 0 }} /></div>
                      <div><label style={s.label}>Reps</label><input value={exReps} onChange={e => setExReps(e.target.value)} style={{ ...s.input, marginBottom: 0 }} /></div>
                      <div><label style={s.label}>Load (kg)</label><input value={exLoad} onChange={e => setExLoad(e.target.value)} style={{ ...s.input, marginBottom: 0 }} /></div>
                    </div>
                    {error && <p style={{ color: "#dc2626", fontSize: "12px", margin: "6px 0" }}>{error}</p>}
                    <div style={{ display: "flex", gap: "8px", marginTop: "8px" }}>
                      <button type="submit" disabled={saving} style={s.btn}>{saving ? "Adding..." : "Add"}</button>
                      <button type="button" onClick={() => setShowExerciseForm(null)} style={s.ghost}>Cancel</button>
                    </div>
                  </form>
                ) : (
                  <button onClick={() => setShowExerciseForm(session.id)} style={{ ...s.ghost, marginTop: "8px", fontSize: "11px" }}>+ Add exercise</button>
                )}
              </div>
            ))}

            {showSessionForm ? (
              <form onSubmit={createSession} style={s.card}>
                <label style={s.label}>Session name *</label>
                <input value={sessionName} onChange={e => setSessionName(e.target.value)} placeholder="e.g. Day 1 - Push" required style={s.input} />
                {error && <p style={{ color: "#dc2626", fontSize: "12px", marginBottom: "8px" }}>{error}</p>}
                <div style={{ display: "flex", gap: "8px" }}>
                  <button type="submit" disabled={saving} style={s.btn}>{saving ? "Adding..." : "Add session"}</button>
                  <button type="button" onClick={() => setShowSessionForm(false)} style={s.ghost}>Cancel</button>
                </div>
              </form>
            ) : (
              <button onClick={() => setShowSessionForm(true)} style={{ ...s.btn, width: "100%", padding: "10px", marginTop: "4px" }}>+ Add session</button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

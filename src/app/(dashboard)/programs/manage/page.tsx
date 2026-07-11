"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import AppHeader from "@/components/app/AppHeader";

type Exercise = { id: string; name: string; sets: number; reps: string; loadTarget: number | null; restSeconds: number | null; order: number; };
type Session = { id: string; name: string; dayOfWeek: number | null; order: number; exercises: Exercise[]; };
type Program = { id: string; name: string; description: string | null; goal: string | null; isActive: boolean; isArchived: boolean; completedAt: string | null; createdAt: string; sessions: Session[]; };
type LibraryOption = { id: string; name: string; category: string | null; muscleGroup: string | null; equipment: string | null };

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
  const [exLibId, setExLibId] = useState("");
  const [exSets, setExSets] = useState("3");
  const [exReps, setExReps] = useState("8-10");
  const [exLoad, setExLoad] = useState("");
  const [exRest, setExRest] = useState("90");
  const [library, setLibrary] = useState<LibraryOption[]>([]);
  const [exSearch, setExSearch] = useState("");
  const [exMuscle, setExMuscle] = useState("");
  const [exCat, setExCat] = useState("");
  const [saving, setSaving] = useState(false);
  const [acting, setActing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const router = useRouter();

  const fetchPrograms = useCallback(async () => {
    setLoading(true);
    const res = await fetch("/api/programs");
    if (res.status === 401) { router.push("/login"); return; }
    const data = await res.json();
    const list = Array.isArray(data) ? data : [];
    setPrograms(list);
    setSelected((prev) => (prev ? list.find((p: Program) => p.id === prev.id) ?? null : null));
    setLoading(false);
  }, [router]);

  useEffect(() => { fetchPrograms(); }, [fetchPrograms]);

  useEffect(() => {
    fetch("/api/library")
      .then((r) => (r.ok ? r.json() : { exercises: [] }))
      .then((d) => setLibrary(d.exercises ?? []))
      .catch(() => {});
  }, []);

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
    if (!exLibId) { setError("Choose an exercise from the library."); return; }
    setSaving(true); setError(null);
    const res = await fetch("/api/workouts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId, libraryExerciseId: exLibId, sets: parseInt(exSets), reps: exReps.trim(),
        loadTarget: exLoad ? parseFloat(exLoad) : undefined,
        restSeconds: exRest ? parseInt(exRest) : undefined,
      }),
    });
    if (res.ok) {
      setExLibId(""); setExSets("3"); setExReps("8-10"); setExLoad(""); setExRest("90");
      setExSearch(""); setExMuscle(""); setExCat(""); setShowExerciseForm(null);
      await fetchPrograms();
    } else {
      const d = await res.json(); setError(d.error || "Failed to add exercise");
    }
    setSaving(false);
  }

  async function programAction(id: string, action: "activate" | "complete" | "archive" | "restore") {
    setActing(true);
    const res = await fetch(`/api/programs/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    if (res.ok) {
      await fetchPrograms();
      if (action === "archive") setSelected(null);
    }
    setActing(false);
  }

  async function deleteProgram(id: string) {
    setActing(true);
    await fetch(`/api/programs/${id}`, { method: "DELETE" });
    setSelected(null);
    setConfirmDelete(null);
    await fetchPrograms();
    setActing(false);
  }

  const s = {
    card: { background: "#f8f9fa", border: "1px solid #e5e7eb", borderRadius: "8px", padding: "16px 20px", marginBottom: "10px" },
    input: { width: "100%", background: "#fafafa", border: "1px solid #e5e7eb", borderRadius: "6px", color: "#111827", fontSize: "14px", padding: "10px 12px", outline: "none", marginBottom: "8px" },
    btn: { background: "#F28500", color: "#fff", border: "none", borderRadius: "6px", fontSize: "13px", fontWeight: "600" as const, padding: "8px 16px", cursor: "pointer" },
    ghost: { background: "transparent", border: "1px solid #e5e7eb", borderRadius: "6px", fontSize: "12px", color: "#6b7280", padding: "6px 12px", cursor: "pointer" },
    label: { display: "block" as const, color: "#6b7280", fontSize: "11px", textTransform: "uppercase" as const, letterSpacing: "0.06em", marginBottom: "4px" },
    danger: { background: "transparent", border: "1px solid rgba(220,38,38,0.4)", borderRadius: "6px", fontSize: "12px", color: "#dc2626", padding: "6px 12px", cursor: "pointer" },
    secondary: { background: "#4169E1", color: "#fff", border: "none", borderRadius: "6px", fontSize: "12px", fontWeight: "600" as const, padding: "6px 12px", cursor: "pointer" },
  };

  const activePrograms = programs.filter(p => p.isActive);
  const inactivePrograms = programs.filter(p => !p.isActive);

  // Searchable exercise picker derived data.
  const libMuscles = Array.from(new Set(library.map(l => l.muscleGroup).filter(Boolean) as string[])).sort();
  const libCats = Array.from(new Set(library.map(l => l.category).filter(Boolean) as string[])).sort();
  const filteredLib = library.filter(l =>
    (!exSearch || l.name.toLowerCase().includes(exSearch.toLowerCase())) &&
    (!exMuscle || l.muscleGroup === exMuscle) &&
    (!exCat || l.category === exCat)
  );
  const selectedLib = library.find(l => l.id === exLibId) ?? null;

  return (
    <div style={{ minHeight: "100vh", background: "#ffffff", fontFamily: "system-ui, sans-serif" }}>
      <AppHeader />

      {/* Confirm delete modal */}
      {confirmDelete && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.4)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 50 }}>
          <div style={{ background: "#fff", borderRadius: "12px", padding: "24px", maxWidth: "320px", width: "calc(100% - 32px)", boxShadow: "0 20px 60px rgba(0,0,0,0.15)" }}>
            <h2 style={{ color: "#111827", fontSize: "16px", fontWeight: "600", marginBottom: "8px" }}>Delete program?</h2>
            <p style={{ color: "#6b7280", fontSize: "13px", marginBottom: "20px", lineHeight: "1.6" }}>This will permanently delete the program, all sessions, exercises, and workout history. This cannot be undone.</p>
            <div style={{ display: "flex", gap: "8px" }}>
              <button onClick={() => setConfirmDelete(null)} style={{ ...s.ghost, flex: 1, textAlign: "center" as const }}>Cancel</button>
              <button onClick={() => deleteProgram(confirmDelete)} disabled={acting} style={{ flex: 1, padding: "8px", background: "#dc2626", color: "#fff", border: "none", borderRadius: "6px", fontSize: "13px", fontWeight: "600" as const, cursor: "pointer" }}>
                {acting ? "Deleting..." : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}

      <div style={{ padding: "20px", maxWidth: "640px", margin: "0 auto" }}>
        {!selected ? (
          <>
            {/* List header */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
              <h2 style={{ color: "#111827", fontSize: "16px", fontWeight: "500" }}>Programs</h2>
              <div style={{ display: "flex", gap: "8px" }}>
                <button onClick={() => router.push("/archived")} style={s.ghost}>Archived</button>
                <button onClick={() => setShowProgramForm(!showProgramForm)} style={s.btn}>{showProgramForm ? "Cancel" : "+ New"}</button>
              </div>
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

            {loading ? (
              <p style={{ color: "#9ca3af", textAlign: "center", padding: "40px 0" }}>Loading...</p>
            ) : programs.length === 0 ? (
              <p style={{ color: "#9ca3af", textAlign: "center", padding: "40px 0" }}>No programs yet</p>
            ) : (
              <>
                {activePrograms.length > 0 && (
                  <>
                    <p style={{ color: "#9ca3af", fontSize: "11px", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: "8px" }}>Active</p>
                    {activePrograms.map(p => <ProgramCard key={p.id} p={p} onSelect={setSelected} onAction={programAction} onDelete={setConfirmDelete} acting={acting} s={s} />)}
                  </>
                )}
                {inactivePrograms.length > 0 && (
                  <>
                    <p style={{ color: "#9ca3af", fontSize: "11px", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: "8px", marginTop: activePrograms.length > 0 ? "16px" : 0 }}>Inactive</p>
                    {inactivePrograms.map(p => <ProgramCard key={p.id} p={p} onSelect={setSelected} onAction={programAction} onDelete={setConfirmDelete} acting={acting} s={s} />)}
                  </>
                )}
              </>
            )}
          </>
        ) : (
          <>
            {/* Program detail */}
            <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "16px" }}>
              <button onClick={() => { setSelected(null); setError(null); }} style={s.ghost}>← Back</button>
              <h2 style={{ color: "#111827", fontSize: "16px", fontWeight: "500", flex: 1 }}>{selected.name}</h2>
              {selected.isActive && (
                <span style={{ color: "#F28500", fontSize: "10px", border: "1px solid rgba(242,133,0,0.3)", borderRadius: "3px", padding: "2px 6px" }}>Active</span>
              )}
            </div>

            {selected.goal && <p style={{ color: "#6b7280", fontSize: "13px", marginBottom: "12px" }}>🎯 {selected.goal}</p>}

            {/* Program-level actions */}
            <div style={{ display: "flex", gap: "8px", marginBottom: "20px", flexWrap: "wrap" as const }}>
              {selected.isActive ? (
                <button onClick={() => programAction(selected.id, "complete")} disabled={acting}
                  style={{ ...s.ghost, borderColor: "rgba(242,133,0,0.4)", color: "#F28500" }}>
                  Mark complete
                </button>
              ) : (
                <>
                  <button onClick={() => programAction(selected.id, "activate")} disabled={acting} style={s.btn}>Set active</button>
                  <button onClick={() => programAction(selected.id, "archive")} disabled={acting} style={s.ghost}>Archive</button>
                  <button onClick={() => setConfirmDelete(selected.id)} style={s.danger}>Delete</button>
                </>
              )}
            </div>

            {selected.sessions.map(session => (
              <div key={session.id} style={s.card}>
                <h3 style={{ color: "#111827", fontSize: "14px", fontWeight: "500", marginBottom: "10px" }}>{session.name}</h3>
                {session.exercises.length === 0 ? (
                  <p style={{ color: "#9ca3af", fontSize: "12px", marginBottom: "8px" }}>No exercises yet</p>
                ) : session.exercises.map(ex => (
                  <div key={ex.id} style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", borderBottom: "1px solid #f0f0f0" }}>
                    <span style={{ color: "#374151", fontSize: "13px" }}>{ex.name}</span>
                    <span style={{ color: "#9ca3af", fontSize: "12px" }}>{ex.sets} × {ex.reps}{ex.loadTarget ? ` @ ${ex.loadTarget}kg` : ""}{ex.restSeconds ? ` · ${ex.restSeconds}s rest` : ""}</span>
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
                    {selectedLib ? (
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", background: "#fff7ed", border: "1px solid #fed7aa", borderRadius: "6px", padding: "8px 10px", marginBottom: "8px" }}>
                        <span style={{ fontSize: "13px", color: "#9a3412" }}>{selectedLib.name}</span>
                        <button type="button" onClick={() => setExLibId("")} style={{ ...s.ghost, fontSize: "11px" }}>Change</button>
                      </div>
                    ) : (
                      <div style={{ marginBottom: "8px" }}>
                        <input value={exSearch} onChange={e => setExSearch(e.target.value)} placeholder="Search exercises…" style={s.input} />
                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px", marginBottom: "8px" }}>
                          <select value={exMuscle} onChange={e => setExMuscle(e.target.value)} style={{ ...s.input, marginBottom: 0 }}>
                            <option value="">All muscles</option>{libMuscles.map(m => <option key={m} value={m}>{m}</option>)}
                          </select>
                          <select value={exCat} onChange={e => setExCat(e.target.value)} style={{ ...s.input, marginBottom: 0 }}>
                            <option value="">All categories</option>{libCats.map(c => <option key={c} value={c}>{c}</option>)}
                          </select>
                        </div>
                        <div style={{ maxHeight: "180px", overflowY: "auto", border: "1px solid #e5e7eb", borderRadius: "6px" }}>
                          {filteredLib.slice(0, 50).map(l => (
                            <button key={l.id} type="button" onClick={() => { setExLibId(l.id); setError(null); }}
                              style={{ display: "block", width: "100%", textAlign: "left", background: "transparent", border: "none", borderBottom: "1px solid #f3f4f6", padding: "8px 10px", fontSize: "13px", color: "#374151", cursor: "pointer" }}>
                              {l.name} <span style={{ color: "#9ca3af" }}>· {l.muscleGroup}{l.category ? ` · ${l.category}` : ""}</span>
                            </button>
                          ))}
                          {filteredLib.length === 0 && <div style={{ padding: "10px", color: "#9ca3af", fontSize: "12px" }}>No matches.</div>}
                          {filteredLib.length > 50 && <div style={{ padding: "8px 10px", color: "#9ca3af", fontSize: "11px" }}>Showing first 50 — refine your search.</div>}
                        </div>
                      </div>
                    )}
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: "8px" }}>
                      <div><label style={s.label}>Sets</label><input value={exSets} onChange={e => setExSets(e.target.value)} style={{ ...s.input, marginBottom: 0 }} /></div>
                      <div><label style={s.label}>Reps</label><input value={exReps} onChange={e => setExReps(e.target.value)} style={{ ...s.input, marginBottom: 0 }} /></div>
                      <div><label style={s.label}>Load (kg)</label><input value={exLoad} onChange={e => setExLoad(e.target.value)} style={{ ...s.input, marginBottom: 0 }} /></div>
                      <div><label style={s.label}>Rest (s)</label><input value={exRest} onChange={e => setExRest(e.target.value)} inputMode="numeric" style={{ ...s.input, marginBottom: 0 }} /></div>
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

type StyleMap = Record<string, React.CSSProperties>;

function ProgramCard({ p, onSelect, onAction, onDelete, acting, s }: {
  p: Program;
  onSelect: (p: Program) => void;
  onAction: (id: string, action: "activate" | "complete" | "archive" | "restore") => void;
  onDelete: (id: string) => void;
  acting: boolean;
  s: StyleMap;
}) {
  return (
    <div style={{ background: "#f8f9fa", border: "1px solid #e5e7eb", borderRadius: "8px", padding: "16px 20px", marginBottom: "10px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "4px" }}>
        <h3 onClick={() => onSelect(p)} style={{ color: "#111827", fontSize: "15px", fontWeight: "500", cursor: "pointer" }}>{p.name}</h3>
        {p.isActive && <span style={{ color: "#F28500", fontSize: "10px", border: "1px solid rgba(242,133,0,0.3)", borderRadius: "3px", padding: "2px 6px", flexShrink: 0, marginLeft: "8px" }}>Active</span>}
      </div>
      {p.goal && <p style={{ color: "#6b7280", fontSize: "12px", marginBottom: "4px" }}>🎯 {p.goal}</p>}
      {p.completedAt && <p style={{ color: "#9ca3af", fontSize: "11px", marginBottom: "6px" }}>Completed {new Date(p.completedAt).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" })}</p>}
      <p style={{ color: "#9ca3af", fontSize: "11px", marginBottom: "10px" }}>{p.sessions.length} session{p.sessions.length !== 1 ? "s" : ""} · {p.sessions.reduce((a, s) => a + s.exercises.length, 0)} exercises</p>

      <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" as const }}>
        <button onClick={() => onSelect(p)} style={{ ...s.ghost, fontSize: "11px" }}>View</button>
        {p.isActive ? (
          <button onClick={() => onAction(p.id, "complete")} disabled={acting} style={{ ...s.ghost, borderColor: "rgba(242,133,0,0.4)", color: "#F28500", fontSize: "11px" }}>
            Mark complete
          </button>
        ) : (
          <>
            <button onClick={() => onAction(p.id, "activate")} disabled={acting} style={{ ...s.btn, fontSize: "11px", padding: "5px 10px" }}>Set active</button>
            <button onClick={() => onAction(p.id, "archive")} disabled={acting} style={{ ...s.ghost, fontSize: "11px" }}>Archive</button>
            <button onClick={() => onDelete(p.id)} style={{ background: "transparent", border: "1px solid rgba(220,38,38,0.3)", borderRadius: "6px", fontSize: "11px", color: "#dc2626", padding: "5px 10px", cursor: "pointer" }}>Delete</button>
          </>
        )}
      </div>
    </div>
  );
}

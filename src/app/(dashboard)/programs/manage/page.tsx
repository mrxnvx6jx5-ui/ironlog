"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import AppHeader from "@/components/app/AppHeader";
import { Button, Card, Tag } from "@/components/ds";
import Notice from "@/components/app/Notice";
import { eyebrow, field as input, microLabel as miniLabel, muted } from "@/components/ds/text";
import { describePrescription } from "@/lib/workout/duration";
import { dateKey } from "@/lib/programs/schedule";

type Exercise = { id: string; name: string; sets: number; reps: string; durationSeconds?: number | null; distanceMeters?: number | null; loadTarget: number | null; restSeconds: number | null; order: number; };
type Session = { id: string; name: string; dayOfWeek: number | null; order: number; exercises: Exercise[]; };
type ProgramBreak = { id: string; startDate: string; endDate: string; reason: string | null };
type Program = { id: string; name: string; description: string | null; goal: string | null; isActive: boolean; isArchived: boolean; completedAt: string | null; createdAt: string; sessions: Session[]; breaks?: ProgramBreak[]; };
type LibraryOption = { id: string; name: string; category: string | null; muscleGroup: string | null; equipment: string | null };

/** Today as YYYY-MM-DD, for comparing against a break's range and for the
 *  date inputs' min attribute — a break can't be backdated. */
function todayKey(): string {
  return dateKey(new Date());
}

function formatBreakDate(key: string): string {
  // Constructed from the parts rather than `new Date(key)`, which parses a
  // bare "YYYY-MM-DD" as UTC midnight — a date that reads as yesterday in
  // every timezone west of Greenwich.
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-AU", { day: "numeric", month: "short" });
}

export default function ProgramsPage() {
  const [programs, setPrograms] = useState<Program[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Program | null>(null);
  const [showSessionForm, setShowSessionForm] = useState(false);
  const [showExerciseForm, setShowExerciseForm] = useState<string | null>(null);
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
  const [showBreakForm, setShowBreakForm] = useState(false);
  const [breakStart, setBreakStart] = useState("");
  const [breakEnd, setBreakEnd] = useState("");
  const [breakReason, setBreakReason] = useState("");
  const [breakResult, setBreakResult] = useState<string | null>(null);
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

  async function addBreak(e: React.FormEvent) {
    e.preventDefault();
    if (!selected) return;
    setSaving(true); setError(null); setBreakResult(null);
    const res = await fetch(`/api/programs/${selected.id}/breaks`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        startDate: breakStart,
        endDate: breakEnd,
        reason: breakReason.trim() || undefined,
        tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      setBreakStart(""); setBreakEnd(""); setBreakReason(""); setShowBreakForm(false);
      setBreakResult(
        data.sessionsMoved > 0
          ? `${data.sessionsMoved} session${data.sessionsMoved === 1 ? "" : "s"} moved. Training resumes ${formatBreakDate(data.resumesOn)}.`
          : `Break added. Training resumes ${formatBreakDate(data.resumesOn)}.`,
      );
      await fetchPrograms();
    } else {
      setError(data.error || "Could not add the break.");
    }
    setSaving(false);
  }

  async function deleteProgram(id: string) {
    setActing(true);
    await fetch(`/api/programs/${id}`, { method: "DELETE" });
    setSelected(null);
    setConfirmDelete(null);
    await fetchPrograms();
    setActing(false);
  }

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
    <div style={{ minHeight: "100dvh", background: "var(--color-bg-canvas)", fontFamily: "var(--font-body)" }}>
      <AppHeader />

      {/* Confirm delete modal */}
      {confirmDelete && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(59,52,44,0.45)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 50, padding: "var(--space-3)" }}>
          <Card padding="var(--space-4)" style={{ maxWidth: "340px", width: "100%", boxShadow: "var(--shadow-md)" }}>
            <h2 style={{ fontFamily: "var(--font-display)", color: "var(--color-text-primary)", fontSize: "22px", fontWeight: 700, marginBottom: "var(--space-2)" }}>Delete program?</h2>
            <p style={{ color: "var(--color-text-secondary)", fontSize: "var(--text-body-sm-size)", marginBottom: "var(--gap-section)", lineHeight: 1.6 }}>This will permanently delete the program, all sessions, exercises, and workout history. This cannot be undone.</p>
            <div style={{ display: "flex", gap: "var(--space-2)" }}>
              <Button variant="outline" size="sm" onClick={() => setConfirmDelete(null)} style={{ flex: 1 }}>Cancel</Button>
              <Button variant="danger" size="sm" onClick={() => deleteProgram(confirmDelete)} disabled={acting} style={{ flex: 1 }}>
                {acting ? "Deleting…" : "Delete"}
              </Button>
            </div>
          </Card>
        </div>
      )}

      <div style={{ padding: "var(--gap-section)", maxWidth: "640px", margin: "0 auto" }}>
        {!selected ? (
          <>
            {/* List header */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "var(--space-3)", gap: "var(--space-2)", flexWrap: "wrap" }}>
              <h1 style={{ fontFamily: "var(--font-display)", color: "var(--color-text-primary)", fontSize: "var(--text-h1-size)", fontWeight: "var(--text-h1-weight)", lineHeight: "var(--text-h1-line)" }}>Programs</h1>
              <div style={{ display: "flex", gap: "var(--space-2)" }}>
                <Button variant="outline" size="sm" onClick={() => router.push("/archived")}>Archived</Button>
                <Button variant="primary" size="sm" onClick={() => router.push("/generate")}>New (AI)</Button>
              </div>
            </div>

            {loading ? (
              <p style={{ ...muted, textAlign: "center", padding: "var(--space-6) 0" }}>Loading…</p>
            ) : programs.length === 0 ? (
              <p style={{ ...muted, textAlign: "center", padding: "var(--space-6) 0" }}>No programs yet</p>
            ) : (
              <>
                {activePrograms.length > 0 && (
                  <>
                    <p style={{ ...eyebrow, marginBottom: "var(--space-2)" }}>ACTIVE</p>
                    {activePrograms.map(p => <ProgramCard key={p.id} p={p} onSelect={setSelected} onAction={programAction} onDelete={setConfirmDelete} acting={acting} router={router} />)}
                  </>
                )}
                {inactivePrograms.length > 0 && (
                  <>
                    <p style={{ ...eyebrow, marginBottom: "var(--space-2)", marginTop: activePrograms.length > 0 ? "var(--space-3)" : 0 }}>INACTIVE</p>
                    {inactivePrograms.map(p => <ProgramCard key={p.id} p={p} onSelect={setSelected} onAction={programAction} onDelete={setConfirmDelete} acting={acting} router={router} />)}
                  </>
                )}
              </>
            )}
          </>
        ) : (
          <>
            {/* Program detail. Back + title + tag + two buttons used to be one
                unwrapped row — five items that don't fit at 320–375px without
                squeezing the name or wrapping button labels mid-word. Letting
                the row wrap keeps every item a normal size; Summary and
                Progression just drop to their own line under a long name. */}
            <div style={{ display: "flex", alignItems: "center", gap: "var(--gap-inline)", marginBottom: "var(--space-3)", flexWrap: "wrap" }}>
              <Button variant="outline" size="sm" onClick={() => { setSelected(null); setError(null); }}>Back</Button>
              <h1 style={{ fontFamily: "var(--font-display)", color: "var(--color-text-primary)", fontSize: "var(--text-h2-size)", fontWeight: "var(--text-h2-weight)", flex: 1, minWidth: "140px", margin: 0 }}>{selected.name}</h1>
              {selected.isActive && <Tag tone="ochre" size="sm">Active</Tag>}
              <Button variant="ghost" size="sm" onClick={() => router.push(`/programs/${selected.id}/summary`)}>Summary</Button>
              <Button variant="ghost" size="sm" onClick={() => router.push(`/programs/${selected.id}/progression`)}>Progression</Button>
            </div>

            {selected.goal && <p style={{ color: "var(--color-text-secondary)", fontSize: "var(--text-body-sm-size)", marginBottom: "12px" }}>{selected.goal}</p>}

            {/* Program-level actions */}
            <div style={{ display: "flex", gap: "var(--space-2)", marginBottom: "var(--gap-section)", flexWrap: "wrap" }}>
              {selected.isActive ? (
                <>
                  <Button variant="outline" size="sm" onClick={() => programAction(selected.id, "complete")} disabled={acting}
                    style={{ borderColor: "var(--color-brand-primary)", color: "var(--color-brand-primary)" }}>
                    Mark complete
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => { setShowBreakForm(true); setError(null); setBreakResult(null); }} disabled={acting}>
                    Take a break
                  </Button>
                </>
              ) : (
                <>
                  <Button variant="primary" size="sm" onClick={() => programAction(selected.id, "activate")} disabled={acting}>Set active</Button>
                  <Button variant="outline" size="sm" onClick={() => programAction(selected.id, "archive")} disabled={acting}>Archive</Button>
                  <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(selected.id)} style={{ color: "var(--color-status-danger)" }}>Delete</Button>
                </>
              )}
            </div>

            {breakResult && <Notice tone="success" style={{ marginBottom: "var(--gap-inline)" }}>{breakResult}</Notice>}

            {/* Breaks — injury, holiday, anything else. A break ending today
                or later is still relevant; one that's fully past is kept for
                the record but shown muted rather than hidden. */}
            {selected.breaks && selected.breaks.length > 0 && (
              <div style={{ marginBottom: "var(--gap-inline)" }}>
                <p style={{ ...eyebrow, marginBottom: "6px" }}>BREAKS</p>
                {selected.breaks
                  .slice()
                  .sort((a, b) => b.startDate.localeCompare(a.startDate))
                  .map((b) => {
                    const current = b.endDate >= todayKey();
                    return (
                      <div key={b.id} style={{ display: "flex", alignItems: "center", gap: "var(--space-2)", padding: "4px 0", fontSize: "var(--text-label-size)", color: current ? "var(--color-text-primary)" : "var(--color-text-muted)" }}>
                        {current && <Tag tone="ochre" size="sm">BREAK</Tag>}
                        <span>{b.reason ? `${b.reason}: ` : ""}{formatBreakDate(b.startDate)} – {formatBreakDate(b.endDate)}</span>
                      </div>
                    );
                  })}
              </div>
            )}

            {showBreakForm && (
              <Card tone="surface" padding="var(--space-3) var(--gap-section)" style={{ marginBottom: "var(--gap-inline)" }}>
                <h3 style={{ fontFamily: "var(--font-display)", color: "var(--color-text-primary)", fontSize: "18px", fontWeight: 700, marginBottom: "var(--space-1)" }}>Take a break</h3>
                <p style={{ color: "var(--color-text-secondary)", fontSize: "var(--text-body-sm-size)", marginBottom: "var(--space-2)" }}>
                  Sessions in this date range move out, and training resumes the Monday of the following week.
                </p>
                <form onSubmit={addBreak}>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--space-2)", marginBottom: "var(--space-2)" }}>
                    <div>
                      <label style={miniLabel}>Starts *</label>
                      <input type="date" value={breakStart} min={todayKey()} onChange={e => setBreakStart(e.target.value)} required style={input} />
                    </div>
                    <div>
                      <label style={miniLabel}>Ends *</label>
                      <input type="date" value={breakEnd} min={breakStart || todayKey()} onChange={e => setBreakEnd(e.target.value)} required style={input} />
                    </div>
                  </div>
                  <label style={miniLabel}>Reason (optional)</label>
                  <input value={breakReason} onChange={e => setBreakReason(e.target.value)} placeholder="e.g. Injury, holiday" style={{ ...input, marginBottom: "var(--space-2)" }} />
                  {error && <Notice tone="danger">{error}</Notice>}
                  <div style={{ display: "flex", gap: "var(--space-2)", marginTop: "var(--space-2)" }}>
                    <Button type="submit" variant="primary" size="sm" disabled={saving}>{saving ? "Adding…" : "Add break"}</Button>
                    <Button type="button" variant="outline" size="sm" onClick={() => { setShowBreakForm(false); setError(null); }}>Cancel</Button>
                  </div>
                </form>
              </Card>
            )}

            {selected.sessions.map(session => (
              <Card key={session.id} tone="surface" padding="var(--space-3) var(--gap-section)" style={{ marginBottom: "var(--gap-inline)" }}>
                <h3 style={{ fontFamily: "var(--font-display)", color: "var(--color-text-primary)", fontSize: "22px", fontWeight: 700, marginBottom: "var(--gap-inline)" }}>{session.name}</h3>
                {session.exercises.length === 0 ? (
                  <p style={{ ...eyebrow, marginBottom: "var(--space-2)" }}>NO EXERCISES YET</p>
                ) : session.exercises.map(ex => (
                  <div key={ex.id} style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", borderBottom: "var(--border-hairline)", gap: "var(--space-2)" }}>
                    <span style={{ color: "var(--color-text-primary)", fontSize: "var(--text-label-size)" }}>{ex.name}</span>
                    <span style={{ ...eyebrow, whiteSpace: "nowrap" }}>{describePrescription(ex.sets, ex.reps, ex.durationSeconds, ex.distanceMeters)}{ex.loadTarget ? ` @ ${ex.loadTarget}kg` : ""}{ex.restSeconds ? ` · ${ex.restSeconds}s rest` : ""}</span>
                  </div>
                ))}
                {session.exercises.length > 0 && (
                  <Button
                    variant="primary"
                    fullWidth
                    onClick={(e) => { e.stopPropagation(); router.push(`/log?sessionId=${session.id}`); }}
                    style={{ marginTop: "var(--space-2)", marginBottom: "var(--space-1)" }}
                  >
                    Log workout
                  </Button>
                )}
                {showExerciseForm === session.id ? (
                  <form onSubmit={e => createExercise(e, session.id)} style={{ marginTop: "var(--gap-inline)" }}>
                    {selectedLib ? (
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "var(--space-2)", background: "var(--color-wash-accent)", borderRadius: "var(--radius-sm)", padding: "var(--space-2) var(--gap-inline)", marginBottom: "var(--space-2)" }}>
                        <span style={{ fontSize: "var(--text-label-size)", color: "var(--color-brand-accent-hover)", fontWeight: 600 }}>{selectedLib.name}</span>
                        <Button type="button" variant="ghost" size="sm" onClick={() => setExLibId("")}>Change</Button>
                      </div>
                    ) : (
                      <div style={{ marginBottom: "var(--space-2)" }}>
                        <input value={exSearch} onChange={e => setExSearch(e.target.value)} placeholder="Search exercises…" aria-label="Search exercises" style={{ ...input, marginBottom: "var(--space-2)" }} />
                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--space-2)", marginBottom: "var(--space-2)" }}>
                          <select value={exMuscle} onChange={e => setExMuscle(e.target.value)} aria-label="Filter by muscle" style={input}>
                            <option value="">All muscles</option>{libMuscles.map(m => <option key={m} value={m}>{m}</option>)}
                          </select>
                          <select value={exCat} onChange={e => setExCat(e.target.value)} aria-label="Filter by category" style={input}>
                            <option value="">All categories</option>{libCats.map(c => <option key={c} value={c}>{c}</option>)}
                          </select>
                        </div>
                        <div style={{ maxHeight: "180px", overflowY: "auto", border: "var(--border-hairline)", borderRadius: "6px" }}>
                          {filteredLib.slice(0, 50).map(l => (
                            <button key={l.id} type="button" onClick={() => { setExLibId(l.id); setError(null); }}
                              style={{ display: "block", width: "100%", textAlign: "left", background: "transparent", border: "none", borderBottom: "var(--border-hairline)", padding: "var(--space-2) var(--gap-inline)", fontFamily: "var(--font-body)", fontSize: "var(--text-label-size)", color: "var(--color-text-primary)", cursor: "pointer", transition: "var(--transition-colors)" }}>
                              {l.name} <span style={{ color: "var(--color-text-muted)" }}>· {l.muscleGroup}{l.category ? ` · ${l.category}` : ""}</span>
                            </button>
                          ))}
                          {filteredLib.length === 0 && <div style={{ padding: "var(--gap-inline)", color: "var(--color-text-muted)", fontSize: "var(--text-eyebrow-size)" }}>No matches.</div>}
                          {filteredLib.length > 50 && <div style={{ padding: "var(--space-2) var(--gap-inline)", color: "var(--color-text-muted)", fontSize: "var(--text-meta-size)" }}>Showing first 50 — refine your search.</div>}
                        </div>
                      </div>
                    )}
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: "var(--space-2)" }}>
                      <div><label style={miniLabel}>Sets</label><input value={exSets} onChange={e => setExSets(e.target.value)} inputMode="numeric" style={input} /></div>
                      {/* Reps stays full-keyboard — it's a range string ("8-10" by
                          default, see exReps' initial state), and a numeric pad
                          can't type the hyphen. */}
                      <div><label style={miniLabel}>Reps</label><input value={exReps} onChange={e => setExReps(e.target.value)} style={input} /></div>
                      <div><label style={miniLabel}>Load (kg)</label><input value={exLoad} onChange={e => setExLoad(e.target.value)} inputMode="decimal" style={input} /></div>
                      <div><label style={miniLabel}>Rest (s)</label><input value={exRest} onChange={e => setExRest(e.target.value)} inputMode="numeric" style={input} /></div>
                    </div>
                    {error && <p style={{ color: "var(--color-status-danger)", fontSize: "var(--text-eyebrow-size)", margin: "6px 0" }}>{error}</p>}
                    <div style={{ display: "flex", gap: "var(--space-2)", marginTop: "var(--space-2)" }}>
                      <Button type="submit" variant="primary" size="sm" disabled={saving}>{saving ? "Adding…" : "Add"}</Button>
                      <Button type="button" variant="outline" size="sm" onClick={() => setShowExerciseForm(null)}>Cancel</Button>
                    </div>
                  </form>
                ) : (
                  <Button variant="outline" size="sm" onClick={() => setShowExerciseForm(session.id)} style={{ marginTop: "var(--space-2)" }}>Add exercise</Button>
                )}
              </Card>
            ))}

            {showSessionForm ? (
              <Card tone="surface" padding="var(--space-3) var(--gap-section)" style={{ marginBottom: "var(--gap-inline)" }}>
                <form onSubmit={createSession}>
                  <label style={miniLabel}>Session name *</label>
                  <input value={sessionName} onChange={e => setSessionName(e.target.value)} placeholder="e.g. Day 1 - Push" required style={{ ...input, marginBottom: "var(--space-2)" }} />
                  {error && <Notice tone="danger">{error}</Notice>}
                  <div style={{ display: "flex", gap: "var(--space-2)" }}>
                    <Button type="submit" variant="primary" size="sm" disabled={saving}>{saving ? "Adding…" : "Add session"}</Button>
                    <Button type="button" variant="outline" size="sm" onClick={() => setShowSessionForm(false)}>Cancel</Button>
                  </div>
                </form>
              </Card>
            ) : (
              <Button variant="primary" fullWidth onClick={() => setShowSessionForm(true)} style={{ marginTop: "var(--space-1)" }}>Add session</Button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function ProgramCard({ p, onSelect, onAction, onDelete, acting, router }: {
  p: Program;
  onSelect: (p: Program) => void;
  onAction: (id: string, action: "activate" | "complete" | "archive" | "restore") => void;
  onDelete: (id: string) => void;
  acting: boolean;
  router: ReturnType<typeof useRouter>;
}) {
  return (
    <Card tone="surface" padding="var(--space-3) var(--gap-section)" style={{ marginBottom: "var(--gap-inline)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "var(--space-1)", gap: "var(--space-2)" }}>
        <h3 onClick={() => onSelect(p)} style={{ fontFamily: "var(--font-display)", color: "var(--color-text-primary)", fontSize: "22px", fontWeight: 700, cursor: "pointer", margin: 0 }}>{p.name}</h3>
        {p.isActive && <Tag tone="ochre" size="sm" style={{ flexShrink: 0 }}>Active</Tag>}
      </div>
      {p.goal && <p style={{ color: "var(--color-text-secondary)", fontSize: "var(--text-body-sm-size)", marginBottom: "var(--space-1)" }}>{p.goal}</p>}
      {p.completedAt && <p style={{ ...eyebrow, marginBottom: "6px" }}>COMPLETED {new Date(p.completedAt).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" }).toUpperCase()}</p>}
      <p style={{ ...eyebrow, marginBottom: "var(--gap-inline)" }}>{p.sessions.length} SESSION{p.sessions.length !== 1 ? "S" : ""} · {p.sessions.reduce((a, s) => a + s.exercises.length, 0)} EXERCISES</p>

      <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
        <Button variant="outline" size="sm" onClick={() => onSelect(p)}>View</Button>
        <Button variant="outline" size="sm" onClick={() => router.push(`/programs/${p.id}/summary`)}>Summary</Button>
        {p.isActive ? (
          <Button variant="outline" size="sm" onClick={() => onAction(p.id, "complete")} disabled={acting}
            style={{ borderColor: "var(--color-brand-primary)", color: "var(--color-brand-primary)" }}>
            Mark complete
          </Button>
        ) : (
          <>
            <Button variant="primary" size="sm" onClick={() => onAction(p.id, "activate")} disabled={acting}>Set active</Button>
            <Button variant="outline" size="sm" onClick={() => onAction(p.id, "archive")} disabled={acting}>Archive</Button>
            <Button variant="ghost" size="sm" onClick={() => onDelete(p.id)} style={{ color: "var(--color-status-danger)" }}>Delete</Button>
          </>
        )}
      </div>
    </Card>
  );
}


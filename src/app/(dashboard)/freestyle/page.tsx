"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import AppHeader from "@/components/app/AppHeader";
import { Button, Card, Tag } from "@/components/ds";
import Notice from "@/components/app/Notice";

type LibraryOption = { id: string; name: string; category: string | null; muscleGroup: string | null };
type PickedEx = { key: string; libraryExerciseId: string; name: string; muscleGroup: string | null; sets: string; reps: string; load: string; rest: string };
type SectionType = "reps" | "superset" | "amrap" | "interval";
type BuilderSection = {
  id: string; name: string; type: SectionType;
  timeCapMin: string; work: string; rest: string; setsPerRound: string; roundRest: string; rounds: string;
  exercises: PickedEx[]; pickerOpen: boolean;
};

const TYPE_OPTIONS: { type: SectionType; label: string; hint: string }[] = [
  { type: "reps", label: "Rep-based", hint: "Straight sets — reps & rest" },
  { type: "superset", label: "Superset", hint: "Exercises back-to-back" },
  { type: "amrap", label: "AMRAP", hint: "Time cap — as many rounds as possible" },
  { type: "interval", label: "Interval timer", hint: "Work / rest × rounds" },
];
const NAME_SUGGESTIONS = ["Warm-up", "Main set", "Accessory", "Finisher"];
let counter = 0;
const nextId = () => `s${++counter}`;

export default function FreestylePage() {
  const router = useRouter();
  const [name, setName] = useState("Freestyle session");
  const [library, setLibrary] = useState<LibraryOption[]>([]);
  const [sections, setSections] = useState<BuilderSection[]>([]);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/library").then((r) => (r.ok ? r.json() : { exercises: [] })).then((d) => setLibrary(d.exercises ?? [])).catch(() => {});
  }, []);

  function addSection() {
    setSections((prev) => [...prev, {
      id: nextId(),
      name: NAME_SUGGESTIONS[prev.length] ?? `Section ${prev.length + 1}`,
      type: "reps", timeCapMin: "10", work: "40", rest: "20", setsPerRound: "1", roundRest: "60", rounds: "5",
      exercises: [], pickerOpen: true,
    }]);
  }
  function patchSection(id: string, patch: Partial<BuilderSection>) {
    setSections((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  }
  function removeSection(id: string) {
    setSections((prev) => prev.filter((s) => s.id !== id));
  }
  function addExercise(sectionId: string, l: LibraryOption) {
    setSections((prev) => prev.map((s) => s.id === sectionId
      ? { ...s, exercises: [...s.exercises, { key: `${l.id}-${s.exercises.length}-${Math.floor(performance.now())}`, libraryExerciseId: l.id, name: l.name, muscleGroup: l.muscleGroup, sets: "3", reps: "10", load: "", rest: "90" }] }
      : s));
  }
  function patchExercise(sectionId: string, key: string, patch: Partial<PickedEx>) {
    setSections((prev) => prev.map((s) => s.id === sectionId
      ? { ...s, exercises: s.exercises.map((e) => (e.key === key ? { ...e, ...patch } : e)) }
      : s));
  }
  function removeExercise(sectionId: string, key: string) {
    setSections((prev) => prev.map((s) => s.id === sectionId ? { ...s, exercises: s.exercises.filter((e) => e.key !== key) } : s));
  }

  const totalExercises = sections.reduce((a, s) => a + s.exercises.length, 0);

  async function start() {
    const usable = sections.filter((s) => s.exercises.length > 0);
    if (usable.length === 0) { setError("Add at least one section with an exercise."); return; }
    setStarting(true); setError(null);
    const payload = {
      name: name.trim() || "Freestyle session",
      sections: usable.map((s) => ({
        name: s.name.trim() || "Section",
        type: s.type,
        timeCapSeconds: s.type === "amrap" && s.timeCapMin ? Math.round(parseFloat(s.timeCapMin) * 60) : null,
        workSeconds: s.type === "interval" && s.work ? parseInt(s.work) : null,
        restSeconds: s.type === "interval" && s.rest ? parseInt(s.rest) : null,
        setsPerRound: s.type === "interval" && s.setsPerRound ? parseInt(s.setsPerRound) : null,
        roundRestSeconds: s.type === "interval" && s.roundRest ? parseInt(s.roundRest) : null,
        rounds: s.type === "interval" && s.rounds ? parseInt(s.rounds) : null,
        exercises: s.exercises.map((e) => ({
          libraryExerciseId: e.libraryExerciseId,
          sets: s.type === "reps" || s.type === "superset" ? (parseInt(e.sets) || 1) : 1,
          reps: e.reps.trim() || "10",
          loadTarget: e.load ? parseFloat(e.load) : undefined,
          restSeconds: e.rest ? parseInt(e.rest) : undefined,
        })),
      })),
    };
    const res = await fetch("/api/freestyle", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setError(d.error || "Could not create session.");
      setStarting(false);
      return;
    }
    const { sessionId } = await res.json();
    router.push(`/log?sessionId=${sessionId}`);
  }

  return (
    <div style={{ minHeight: "100vh", background: "var(--color-bg-canvas)", fontFamily: "var(--font-body)" }}>
      <AppHeader />
      <div style={{ maxWidth: "660px", margin: "0 auto", padding: "var(--space-4) var(--space-4) 100px" }}>
        <h1 style={{ fontFamily: "var(--font-display)", fontSize: "var(--text-h1-size)", fontWeight: "var(--text-h1-weight)", lineHeight: "var(--text-h1-line)", color: "var(--color-text-primary)", marginBottom: "var(--space-1)" }}>Freestyle session</h1>
        <p style={{ color: "var(--color-text-secondary)", fontSize: "var(--text-body-sm-size)", marginBottom: "18px" }}>Build the session in sections. Each section has a type — rep-based, superset, AMRAP, or an interval timer.</p>

        {error && <Notice tone="danger">{error}</Notice>}

        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Session name" aria-label="Session name" style={{ ...input, marginBottom: "var(--space-3)", fontWeight: 600 }} />

        {sections.map((s, idx) => (
          <Card key={s.id} padding="14px" style={{ marginBottom: "12px" }}>
            <div style={{ display: "flex", gap: "var(--space-2)", alignItems: "center", marginBottom: "var(--gap-inline)" }}>
              <span style={{ ...miniLabel, marginBottom: 0 }}>#{idx + 1}</span>
              <input value={s.name} onChange={(e) => patchSection(s.id, { name: e.target.value })} placeholder="Section name" aria-label={`Section ${idx + 1} name`} style={{ ...input, fontWeight: 600, flex: 1 }} />
              <button type="button" onClick={() => removeSection(s.id)} title="Remove section" aria-label={`Remove section ${idx + 1}`} style={{ background: "transparent", border: "none", color: "var(--color-status-danger)", cursor: "pointer", fontSize: "18px", lineHeight: 1 }}>×</button>
            </div>

            {/* Type selector */}
            <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginBottom: "6px" }}>
              {TYPE_OPTIONS.map((t) => (
                <button key={t.type} type="button" onClick={() => patchSection(s.id, { type: t.type })} title={t.hint} aria-pressed={s.type === t.type}
                  style={{ background: "transparent", border: "none", padding: 0, cursor: "pointer" }}>
                  <Tag tone={s.type === t.type ? "ochre" : "neutral"} size="sm">{t.label}</Tag>
                </button>
              ))}
            </div>
            <div style={{ ...miniLabel, textTransform: "none", marginBottom: "var(--gap-inline)" }}>{TYPE_OPTIONS.find((t) => t.type === s.type)?.hint}</div>

            {/* Type-specific config */}
            {s.type === "amrap" && (
              <div style={{ marginBottom: "var(--gap-inline)", maxWidth: "160px" }}>
                <label style={miniLabel}>Time cap (min)</label>
                <input value={s.timeCapMin} onChange={(e) => patchSection(s.id, { timeCapMin: e.target.value })} inputMode="numeric" style={mini} />
              </div>
            )}
            {s.type === "interval" && (
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr 1fr", gap: "var(--space-2)", marginBottom: "var(--gap-inline)" }}>
                <div><label style={miniLabel}>Work (s)</label><input value={s.work} onChange={(e) => patchSection(s.id, { work: e.target.value })} inputMode="numeric" style={mini} /></div>
                <div><label style={miniLabel}>Rest (s)</label><input value={s.rest} onChange={(e) => patchSection(s.id, { rest: e.target.value })} inputMode="numeric" style={mini} /></div>
                <div><label style={miniLabel}>Sets/round</label><input value={s.setsPerRound} onChange={(e) => patchSection(s.id, { setsPerRound: e.target.value })} inputMode="numeric" style={mini} /></div>
                <div><label style={miniLabel}>Rounds</label><input value={s.rounds} onChange={(e) => patchSection(s.id, { rounds: e.target.value })} inputMode="numeric" style={mini} /></div>
                <div><label style={miniLabel}>Round rest (s)</label><input value={s.roundRest} onChange={(e) => patchSection(s.id, { roundRest: e.target.value })} inputMode="numeric" style={mini} /></div>
              </div>
            )}

            {/* Exercises */}
            {s.exercises.map((e) => {
              const showSets = s.type === "reps" || s.type === "superset";
              return (
                <div key={e.key} style={{ background: "var(--color-bg-surface)", borderRadius: "var(--radius-sm)", padding: "var(--gap-inline)", marginBottom: "var(--space-2)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px" }}>
                    <span style={{ fontSize: "var(--text-label-size)", fontWeight: 600, color: "var(--color-text-primary)" }}>{e.name}{e.muscleGroup ? <span style={{ color: "var(--color-text-muted)", fontWeight: 400 }}> · {e.muscleGroup}</span> : null}</span>
                    <button type="button" onClick={() => removeExercise(s.id, e.key)} aria-label={`Remove ${e.name}`} style={{ background: "transparent", border: "none", color: "var(--color-status-danger)", cursor: "pointer", fontSize: "15px", lineHeight: 1 }}>×</button>
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: showSets ? "1fr 1fr 1fr 1fr" : "1fr 1fr", gap: "6px" }}>
                    {showSets && <Field label="Sets"><input value={e.sets} onChange={(ev) => patchExercise(s.id, e.key, { sets: ev.target.value })} inputMode="numeric" style={mini} /></Field>}
                    <Field label="Reps"><input value={e.reps} onChange={(ev) => patchExercise(s.id, e.key, { reps: ev.target.value })} style={mini} /></Field>
                    <Field label="Load"><input value={e.load} onChange={(ev) => patchExercise(s.id, e.key, { load: ev.target.value })} placeholder="kg" style={mini} /></Field>
                    {showSets && <Field label="Rest s"><input value={e.rest} onChange={(ev) => patchExercise(s.id, e.key, { rest: ev.target.value })} inputMode="numeric" style={mini} /></Field>}
                  </div>
                </div>
              );
            })}

            {s.pickerOpen
              ? <LibraryPicker library={library} onPick={(l) => addExercise(s.id, l)} onClose={() => patchSection(s.id, { pickerOpen: false })} />
              : <Button variant="outline" size="sm" onClick={() => patchSection(s.id, { pickerOpen: true })} style={{ marginTop: "2px" }}>Add exercise</Button>}
          </Card>
        ))}

        <Button variant="outline" onClick={addSection} fullWidth style={{ borderStyle: "dashed", marginTop: "var(--space-1)" }}>Add section</Button>
      </div>

      {/* Sticky start bar */}
      <div style={{ position: "fixed", bottom: 0, left: 0, right: 0, background: "var(--color-bg-page)", borderTop: "var(--border-hairline)", padding: "12px var(--space-4)" }}>
        <div style={{ maxWidth: "660px", margin: "0 auto", display: "flex", gap: "var(--space-2)", alignItems: "center" }}>
          <span style={{ flex: 1, ...miniLabel, marginBottom: 0 }}>{sections.length} SECTION{sections.length === 1 ? "" : "S"} · {totalExercises} EXERCISE{totalExercises === 1 ? "" : "S"}</span>
          <Button variant="primary" onClick={start} disabled={starting || totalExercises === 0}>
            {starting ? "Starting…" : "Start session"}
          </Button>
        </div>
      </div>
    </div>
  );
}

function LibraryPicker({ library, onPick, onClose }: { library: LibraryOption[]; onPick: (l: LibraryOption) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [muscle, setMuscle] = useState("");
  const [cat, setCat] = useState("");
  const muscles = useMemo(() => Array.from(new Set(library.map((l) => l.muscleGroup).filter(Boolean) as string[])).sort(), [library]);
  const cats = useMemo(() => Array.from(new Set(library.map((l) => l.category).filter(Boolean) as string[])).sort(), [library]);
  const filtered = library.filter((l) =>
    (!q || l.name.toLowerCase().includes(q.toLowerCase())) && (!muscle || l.muscleGroup === muscle) && (!cat || l.category === cat));
  return (
    <div style={{ border: "var(--border-hairline)", borderRadius: "var(--radius-sm)", padding: "var(--gap-inline)", marginTop: "6px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "var(--space-2)" }}>
        <span style={{ ...miniLabel, marginBottom: 0 }}>ADD FROM LIBRARY</span>
        <Button variant="ghost" size="sm" onClick={onClose}>Done</Button>
      </div>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search exercises…" aria-label="Search exercises" style={{ ...mini, marginBottom: "var(--space-2)" }} />
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--space-2)", marginBottom: "var(--space-2)" }}>
        <select value={muscle} onChange={(e) => setMuscle(e.target.value)} aria-label="Filter by muscle" style={mini}><option value="">All muscles</option>{muscles.map((m) => <option key={m} value={m}>{m}</option>)}</select>
        <select value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Filter by category" style={mini}><option value="">All categories</option>{cats.map((c) => <option key={c} value={c}>{c}</option>)}</select>
      </div>
      <div style={{ maxHeight: "180px", overflowY: "auto", border: "var(--border-hairline)", borderRadius: "6px" }}>
        {filtered.slice(0, 50).map((l) => (
          <button key={l.id} type="button" onClick={() => onPick(l)} style={{ display: "block", width: "100%", textAlign: "left", background: "transparent", border: "none", borderBottom: "var(--border-hairline)", padding: "var(--space-2) var(--gap-inline)", fontFamily: "var(--font-body)", fontSize: "var(--text-label-size)", color: "var(--color-text-primary)", cursor: "pointer", transition: "var(--transition-colors)" }}>
            {l.name} <span style={{ color: "var(--color-text-muted)" }}>· {l.muscleGroup}{l.category ? ` · ${l.category}` : ""}</span>
          </button>
        ))}
        {filtered.length === 0 && <div style={{ padding: "var(--gap-inline)", color: "var(--color-text-muted)", fontSize: "var(--text-eyebrow-size)" }}>No matches.</div>}
        {filtered.length > 50 && <div style={{ padding: "var(--space-2) var(--gap-inline)", color: "var(--color-text-muted)", fontSize: "var(--text-meta-size)" }}>Showing first 50 — refine your search.</div>}
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><label style={miniLabel}>{label}</label>{children}</div>;
}

const input: React.CSSProperties = { width: "100%", padding: "12px 14px", border: "var(--border-default)", borderRadius: "var(--radius-sm)", fontSize: "15px", boxSizing: "border-box", fontFamily: "var(--font-body)", color: "var(--color-text-primary)", background: "var(--color-bg-page)", outline: "none", transition: "var(--transition-colors)" };
const mini: React.CSSProperties = { width: "100%", padding: "8px 10px", border: "var(--border-default)", borderRadius: "var(--radius-sm)", fontSize: "var(--text-label-size)", boxSizing: "border-box", fontFamily: "var(--font-body)", color: "var(--color-text-primary)", background: "var(--color-bg-page)", outline: "none", transition: "var(--transition-colors)" };
const miniLabel: React.CSSProperties = { display: "block", fontFamily: "var(--font-mono)", fontSize: "var(--text-micro-size)", color: "var(--color-text-muted)", textTransform: "uppercase", letterSpacing: "var(--text-micro-tracking)", marginBottom: "3px" };

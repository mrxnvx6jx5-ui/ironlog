"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import AppHeader from "@/components/app/AppHeader";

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
    <div style={{ minHeight: "100vh", background: "#f9fafb", fontFamily: "system-ui, sans-serif" }}>
      <AppHeader />
      <div style={{ maxWidth: "660px", margin: "0 auto", padding: "24px 20px 100px" }}>
        <h1 style={{ fontSize: "22px", fontWeight: 700, color: "#111827", marginBottom: "4px" }}>Freestyle session</h1>
        <p style={{ color: "#6b7280", fontSize: "13px", marginBottom: "18px" }}>Build the session in sections. Each section has a type — rep-based, superset, AMRAP, or an interval timer.</p>

        {error && <div style={errorBox}>{error}</div>}

        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Session name" style={{ ...input, marginBottom: "16px", fontWeight: 600 }} />

        {sections.map((s, idx) => (
          <div key={s.id} style={card}>
            <div style={{ display: "flex", gap: "8px", alignItems: "center", marginBottom: "10px" }}>
              <span style={{ fontSize: "11px", fontWeight: 700, color: "#9ca3af" }}>#{idx + 1}</span>
              <input value={s.name} onChange={(e) => patchSection(s.id, { name: e.target.value })} placeholder="Section name" style={{ ...input, fontWeight: 600, flex: 1 }} />
              <button onClick={() => removeSection(s.id)} title="Remove section" style={{ background: "transparent", border: "none", color: "#dc2626", cursor: "pointer", fontSize: "18px" }}>×</button>
            </div>

            {/* Type selector */}
            <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginBottom: "6px" }}>
              {TYPE_OPTIONS.map((t) => (
                <button key={t.type} onClick={() => patchSection(s.id, { type: t.type })} title={t.hint}
                  style={{ padding: "6px 12px", borderRadius: "999px", border: "1px solid", borderColor: s.type === t.type ? "#F28500" : "#d1d5db", background: s.type === t.type ? "#F28500" : "#fff", color: s.type === t.type ? "#fff" : "#374151", fontSize: "12px", fontWeight: 600, cursor: "pointer" }}>
                  {t.label}
                </button>
              ))}
            </div>
            <div style={{ fontSize: "11px", color: "#9ca3af", marginBottom: "10px" }}>{TYPE_OPTIONS.find((t) => t.type === s.type)?.hint}</div>

            {/* Type-specific config */}
            {s.type === "amrap" && (
              <div style={{ marginBottom: "10px", maxWidth: "160px" }}>
                <label style={miniLabel}>Time cap (min)</label>
                <input value={s.timeCapMin} onChange={(e) => patchSection(s.id, { timeCapMin: e.target.value })} inputMode="numeric" style={mini} />
              </div>
            )}
            {s.type === "interval" && (
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr 1fr", gap: "8px", marginBottom: "10px" }}>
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
                <div key={e.key} style={{ background: "#f8f9fa", border: "1px solid #eef0f2", borderRadius: "8px", padding: "10px", marginBottom: "8px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px" }}>
                    <span style={{ fontSize: "13px", fontWeight: 600, color: "#111827" }}>{e.name}{e.muscleGroup ? <span style={{ color: "#9ca3af", fontWeight: 400 }}> · {e.muscleGroup}</span> : null}</span>
                    <button onClick={() => removeExercise(s.id, e.key)} style={{ background: "transparent", border: "none", color: "#dc2626", cursor: "pointer", fontSize: "15px" }}>×</button>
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
              : <button onClick={() => patchSection(s.id, { pickerOpen: true })} style={{ ...ghost, marginTop: "2px" }}>+ Add exercise</button>}
          </div>
        ))}

        <button onClick={addSection} style={{ ...ghost, width: "100%", padding: "12px", borderStyle: "dashed", marginTop: "4px" }}>+ Add section</button>
      </div>

      {/* Sticky start bar */}
      <div style={{ position: "fixed", bottom: 0, left: 0, right: 0, background: "#fff", borderTop: "1px solid #e5e7eb", padding: "12px 20px" }}>
        <div style={{ maxWidth: "660px", margin: "0 auto", display: "flex", gap: "8px", alignItems: "center" }}>
          <span style={{ flex: 1, fontSize: "12px", color: "#9ca3af" }}>{sections.length} section{sections.length === 1 ? "" : "s"} · {totalExercises} exercise{totalExercises === 1 ? "" : "s"}</span>
          <button onClick={start} disabled={starting || totalExercises === 0} style={{ padding: "12px 24px", background: "#F28500", color: "#fff", border: "none", borderRadius: "8px", fontSize: "15px", fontWeight: 700, cursor: starting || totalExercises === 0 ? "not-allowed" : "pointer", opacity: starting || totalExercises === 0 ? 0.6 : 1 }}>
            {starting ? "Starting…" : "Start session"}
          </button>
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
    <div style={{ border: "1px solid #e5e7eb", borderRadius: "8px", padding: "10px", marginTop: "6px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
        <span style={{ fontSize: "12px", fontWeight: 600, color: "#6b7280" }}>Add from library</span>
        <button onClick={onClose} style={{ ...ghost, fontSize: "11px" }}>Done</button>
      </div>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search exercises…" style={{ ...mini, marginBottom: "8px" }} />
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px", marginBottom: "8px" }}>
        <select value={muscle} onChange={(e) => setMuscle(e.target.value)} style={mini}><option value="">All muscles</option>{muscles.map((m) => <option key={m} value={m}>{m}</option>)}</select>
        <select value={cat} onChange={(e) => setCat(e.target.value)} style={mini}><option value="">All categories</option>{cats.map((c) => <option key={c} value={c}>{c}</option>)}</select>
      </div>
      <div style={{ maxHeight: "180px", overflowY: "auto", border: "1px solid #f3f4f6", borderRadius: "6px" }}>
        {filtered.slice(0, 50).map((l) => (
          <button key={l.id} onClick={() => onPick(l)} style={{ display: "block", width: "100%", textAlign: "left", background: "transparent", border: "none", borderBottom: "1px solid #f3f4f6", padding: "8px 10px", fontSize: "13px", color: "#374151", cursor: "pointer" }}>
            + {l.name} <span style={{ color: "#9ca3af" }}>· {l.muscleGroup}{l.category ? ` · ${l.category}` : ""}</span>
          </button>
        ))}
        {filtered.length === 0 && <div style={{ padding: "10px", color: "#9ca3af", fontSize: "12px" }}>No matches.</div>}
        {filtered.length > 50 && <div style={{ padding: "8px 10px", color: "#9ca3af", fontSize: "11px" }}>Showing first 50 — refine your search.</div>}
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><label style={miniLabel}>{label}</label>{children}</div>;
}

const card: React.CSSProperties = { background: "#fff", border: "1px solid #e5e7eb", borderRadius: "12px", padding: "14px", marginBottom: "12px" };
const input: React.CSSProperties = { width: "100%", padding: "10px 12px", border: "1px solid #d1d5db", borderRadius: "8px", fontSize: "14px", boxSizing: "border-box", fontFamily: "inherit", background: "#fff" };
const mini: React.CSSProperties = { width: "100%", padding: "7px 8px", border: "1px solid #d1d5db", borderRadius: "6px", fontSize: "13px", boxSizing: "border-box", fontFamily: "inherit", background: "#fff" };
const miniLabel: React.CSSProperties = { display: "block", fontSize: "10px", color: "#9ca3af", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "3px" };
const ghost: React.CSSProperties = { background: "transparent", border: "1px solid #d1d5db", borderRadius: "8px", color: "#6b7280", fontSize: "13px", fontWeight: 600, padding: "8px 14px", cursor: "pointer" };
const errorBox: React.CSSProperties = { background: "rgba(220,38,38,0.08)", border: "1px solid rgba(220,38,38,0.25)", borderRadius: "6px", padding: "12px 14px", color: "#dc2626", fontSize: "13px", marginBottom: "16px" };

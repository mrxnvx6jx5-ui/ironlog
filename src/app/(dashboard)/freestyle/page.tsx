"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import AppHeader from "@/components/app/AppHeader";

type LibraryOption = { id: string; name: string; category: string | null; muscleGroup: string | null; equipment: string | null };
type Picked = { key: string; libraryExerciseId: string; name: string; muscleGroup: string | null; sets: string; reps: string; load: string; rest: string; group: string };

const BLOCKS = ["", "A", "B", "C", "D", "E"];

export default function FreestylePage() {
  const router = useRouter();
  const [name, setName] = useState("Freestyle session");
  const [library, setLibrary] = useState<LibraryOption[]>([]);
  const [picked, setPicked] = useState<Picked[]>([]);
  const [search, setSearch] = useState("");
  const [muscle, setMuscle] = useState("");
  const [cat, setCat] = useState("");
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Optional round timer attached to the session.
  const [timerOn, setTimerOn] = useState(false);
  const [tCfg, setTCfg] = useState({ work: 30, rest: 15, sets: 3, rounds: 3, roundRest: 60 });

  useEffect(() => {
    fetch("/api/library").then((r) => (r.ok ? r.json() : { exercises: [] })).then((d) => setLibrary(d.exercises ?? [])).catch(() => {});
  }, []);

  const muscles = useMemo(() => Array.from(new Set(library.map((l) => l.muscleGroup).filter(Boolean) as string[])).sort(), [library]);
  const cats = useMemo(() => Array.from(new Set(library.map((l) => l.category).filter(Boolean) as string[])).sort(), [library]);
  const filtered = useMemo(() => library.filter((l) =>
    (!search || l.name.toLowerCase().includes(search.toLowerCase())) &&
    (!muscle || l.muscleGroup === muscle) &&
    (!cat || l.category === cat)
  ), [library, search, muscle, cat]);

  function addExercise(l: LibraryOption) {
    setPicked((p) => [...p, { key: `${l.id}-${p.length}`, libraryExerciseId: l.id, name: l.name, muscleGroup: l.muscleGroup, sets: "3", reps: "10", load: "", rest: "90", group: "" }]);
  }
  function update(key: string, field: keyof Picked, value: string) {
    setPicked((p) => p.map((x) => (x.key === key ? { ...x, [field]: value } : x)));
  }
  function remove(key: string) {
    setPicked((p) => p.filter((x) => x.key !== key));
  }

  // Cluster same-block exercises together (at the block's first appearance) so
  // supersets/circuits render as adjacent blocks in the logger.
  function orderedForStart(): Picked[] {
    const firstIdx: Record<string, number> = {};
    picked.forEach((e, i) => { const b = e.group || `__${i}`; if (firstIdx[b] === undefined) firstIdx[b] = i; });
    return picked.map((e, i) => ({ e, i })).sort((a, b) => {
      const ba = a.e.group || `__${a.i}`, bb = b.e.group || `__${b.i}`;
      return (firstIdx[ba] - firstIdx[bb]) || (a.i - b.i);
    }).map((x) => x.e);
  }

  async function start() {
    if (picked.length === 0) { setError("Add at least one exercise."); return; }
    setStarting(true); setError(null);
    // 1. Create the freestyle session.
    const sRes = await fetch("/api/sessions", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ freestyle: true, name: name.trim() || "Freestyle session" }),
    });
    if (!sRes.ok) { setError("Could not create session."); setStarting(false); return; }
    const session = await sRes.json();

    // 2. Add each exercise (clustered so blocks are adjacent).
    const ordered = orderedForStart();
    for (let i = 0; i < ordered.length; i++) {
      const e = ordered[i];
      const res = await fetch("/api/workouts", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: session.id, libraryExerciseId: e.libraryExerciseId,
          sets: parseInt(e.sets) || 1, reps: e.reps.trim() || "10",
          loadTarget: e.load ? parseFloat(e.load) : undefined,
          restSeconds: e.rest ? parseInt(e.rest) : undefined,
          supersetGroup: e.group || null, order: i,
        }),
      });
      if (!res.ok) { setError("Could not add an exercise."); setStarting(false); return; }
    }

    // 3. Go log it, passing the optional round-timer config through the query.
    const q = new URLSearchParams({ sessionId: session.id });
    if (timerOn) {
      q.set("timer", "1");
      q.set("work", String(tCfg.work)); q.set("rest", String(tCfg.rest));
      q.set("sets", String(tCfg.sets)); q.set("rounds", String(tCfg.rounds)); q.set("roundRest", String(tCfg.roundRest));
    }
    router.push(`/log?${q.toString()}`);
  }

  return (
    <div style={{ minHeight: "100vh", background: "#f9fafb", fontFamily: "system-ui, sans-serif" }}>
      <AppHeader />
      <div style={{ maxWidth: "640px", margin: "0 auto", padding: "24px 20px 100px" }}>
        <h1 style={{ fontSize: "22px", fontWeight: 700, color: "#111827", marginBottom: "4px" }}>Freestyle session</h1>
        <p style={{ color: "#6b7280", fontSize: "13px", marginBottom: "18px" }}>Build a one-off session from the library. Group exercises into a Block (A/B/…) to make a superset or circuit.</p>

        {error && <div style={errorBox}>{error}</div>}

        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Session name" style={{ ...input, marginBottom: "16px", fontWeight: 600 }} />

        {/* Picked exercises */}
        {picked.length > 0 && (
          <div style={{ marginBottom: "16px" }}>
            {picked.map((e) => (
              <div key={e.key} style={card}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px", gap: "8px" }}>
                  <div style={{ fontSize: "14px", fontWeight: 600, color: "#111827" }}>{e.name}{e.muscleGroup ? <span style={{ color: "#9ca3af", fontWeight: 400 }}> · {e.muscleGroup}</span> : null}</div>
                  <button onClick={() => remove(e.key)} style={{ background: "transparent", border: "none", color: "#dc2626", cursor: "pointer", fontSize: "16px" }}>×</button>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr 1.2fr", gap: "6px" }}>
                  <Field label="Sets"><input value={e.sets} onChange={(ev) => update(e.key, "sets", ev.target.value)} inputMode="numeric" style={mini} /></Field>
                  <Field label="Reps"><input value={e.reps} onChange={(ev) => update(e.key, "reps", ev.target.value)} style={mini} /></Field>
                  <Field label="Load"><input value={e.load} onChange={(ev) => update(e.key, "load", ev.target.value)} placeholder="kg" style={mini} /></Field>
                  <Field label="Rest s"><input value={e.rest} onChange={(ev) => update(e.key, "rest", ev.target.value)} inputMode="numeric" style={mini} /></Field>
                  <Field label="Block">
                    <select value={e.group} onChange={(ev) => update(e.key, "group", ev.target.value)} style={mini}>
                      {BLOCKS.map((b) => <option key={b} value={b}>{b === "" ? "—" : b}</option>)}
                    </select>
                  </Field>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Library picker */}
        <div style={{ ...card, marginBottom: "16px" }}>
          <div style={{ fontSize: "12px", fontWeight: 600, color: "#6b7280", marginBottom: "8px" }}>Add from library</div>
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search exercises…" style={{ ...input, marginBottom: "8px" }} />
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px", marginBottom: "8px" }}>
            <select value={muscle} onChange={(e) => setMuscle(e.target.value)} style={input}><option value="">All muscles</option>{muscles.map((m) => <option key={m} value={m}>{m}</option>)}</select>
            <select value={cat} onChange={(e) => setCat(e.target.value)} style={input}><option value="">All categories</option>{cats.map((c) => <option key={c} value={c}>{c}</option>)}</select>
          </div>
          <div style={{ maxHeight: "220px", overflowY: "auto", border: "1px solid #e5e7eb", borderRadius: "8px" }}>
            {filtered.slice(0, 60).map((l) => (
              <button key={l.id} onClick={() => addExercise(l)} style={{ display: "block", width: "100%", textAlign: "left", background: "transparent", border: "none", borderBottom: "1px solid #f3f4f6", padding: "9px 12px", fontSize: "13px", color: "#374151", cursor: "pointer" }}>
                + {l.name} <span style={{ color: "#9ca3af" }}>· {l.muscleGroup}{l.category ? ` · ${l.category}` : ""}</span>
              </button>
            ))}
            {filtered.length === 0 && <div style={{ padding: "10px", color: "#9ca3af", fontSize: "12px" }}>No matches.</div>}
            {filtered.length > 60 && <div style={{ padding: "8px 12px", color: "#9ca3af", fontSize: "11px" }}>Showing first 60 — refine your search.</div>}
          </div>
        </div>

        {/* Optional round timer */}
        <div style={{ ...card, marginBottom: "16px" }}>
          <label style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "14px", color: "#111827", cursor: "pointer" }}>
            <input type="checkbox" checked={timerOn} onChange={(e) => setTimerOn(e.target.checked)} />
            Add a round / interval timer to this session
          </label>
          {timerOn && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginTop: "12px" }}>
              {(["work", "rest", "sets", "rounds", "roundRest"] as const).map((k) => (
                <div key={k} style={{ flex: "1 1 90px" }}>
                  <label style={{ display: "block", fontSize: "11px", color: "#6b7280", marginBottom: "4px" }}>
                    {k === "roundRest" ? "Round rest (s)" : k === "sets" ? "Sets/round" : k === "rounds" ? "Rounds" : `${k[0].toUpperCase()}${k.slice(1)} (s)`}
                  </label>
                  <input type="number" min={0} value={tCfg[k]} onChange={(e) => setTCfg((c) => ({ ...c, [k]: Math.max(0, Number(e.target.value) || 0) }))} style={mini} />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Sticky start bar */}
      <div style={{ position: "fixed", bottom: 0, left: 0, right: 0, background: "#fff", borderTop: "1px solid #e5e7eb", padding: "12px 20px" }}>
        <div style={{ maxWidth: "640px", margin: "0 auto", display: "flex", gap: "8px", alignItems: "center" }}>
          <span style={{ flex: 1, fontSize: "12px", color: "#9ca3af" }}>{picked.length} exercise{picked.length === 1 ? "" : "s"}{timerOn ? " · round timer on" : ""}</span>
          <button onClick={start} disabled={starting || picked.length === 0} style={{ padding: "12px 24px", background: "#F28500", color: "#fff", border: "none", borderRadius: "8px", fontSize: "15px", fontWeight: 700, cursor: starting || picked.length === 0 ? "not-allowed" : "pointer", opacity: starting || picked.length === 0 ? 0.6 : 1 }}>
            {starting ? "Starting…" : "Start session"}
          </button>
        </div>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label style={{ display: "block", fontSize: "10px", color: "#9ca3af", textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "3px" }}>{label}</label>
      {children}
    </div>
  );
}

const card: React.CSSProperties = { background: "#fff", border: "1px solid #e5e7eb", borderRadius: "12px", padding: "14px", marginBottom: "10px" };
const input: React.CSSProperties = { width: "100%", padding: "10px 12px", border: "1px solid #d1d5db", borderRadius: "8px", fontSize: "14px", boxSizing: "border-box", fontFamily: "inherit", background: "#fff" };
const mini: React.CSSProperties = { width: "100%", padding: "7px 8px", border: "1px solid #d1d5db", borderRadius: "6px", fontSize: "13px", boxSizing: "border-box", fontFamily: "inherit", background: "#fff" };
const errorBox: React.CSSProperties = { background: "rgba(220,38,38,0.08)", border: "1px solid rgba(220,38,38,0.25)", borderRadius: "6px", padding: "12px 14px", color: "#dc2626", fontSize: "13px", marginBottom: "16px" };

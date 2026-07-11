"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

type LibExercise = {
  id: string;
  name: string;
  category: string | null;
  muscleGroup: string | null;
  equipment: string | null;
  instructions: string | null;
  videoUrl: string | null;
  isActive: boolean;
};
type Suggestion = { text: string; count: number; lastSeen: string };
type SortKey = "name" | "category" | "muscleGroup";

export default function AdminLibraryPage() {
  const [exercises, setExercises] = useState<LibExercise[]>([]);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [muscle, setMuscle] = useState("");
  const [equip, setEquip] = useState("");
  const [status, setStatus] = useState<"all" | "active" | "inactive">("all");
  const [sort, setSort] = useState<SortKey>("name");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");

  const load = useCallback(async () => {
    setLoading(true);
    const [libRes, sugRes] = await Promise.all([
      fetch("/api/admin/library"),
      fetch("/api/admin/library/suggestions"),
    ]);
    if (!libRes.ok) {
      const d = await libRes.json().catch(() => ({}));
      setError(d.error || "Failed to load the library");
      setLoading(false);
      return;
    }
    setExercises((await libRes.json()).exercises ?? []);
    if (sugRes.ok) setSuggestions((await sugRes.json()).suggestions ?? []);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  async function toggleActive(ex: LibExercise) {
    const res = await fetch("/api/admin/library", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: ex.id, isActive: !ex.isActive }),
    });
    if (res.ok) setExercises((prev) => prev.map((x) => (x.id === ex.id ? { ...x, isActive: !x.isActive } : x)));
  }

  const { categories, muscles, equipment } = useMemo(() => {
    const uniq = (key: keyof LibExercise) =>
      Array.from(new Set(exercises.map((e) => e[key]).filter(Boolean) as string[])).sort();
    return { categories: uniq("category"), muscles: uniq("muscleGroup"), equipment: uniq("equipment") };
  }, [exercises]);

  const filtered = useMemo(() => {
    const ql = q.trim().toLowerCase();
    const list = exercises.filter((e) =>
      (!ql || e.name.toLowerCase().includes(ql)) &&
      (!cat || e.category === cat) &&
      (!muscle || e.muscleGroup === muscle) &&
      (!equip || e.equipment === equip) &&
      (status === "all" || (status === "active" ? e.isActive : !e.isActive))
    );
    const dir = sortDir === "asc" ? 1 : -1;
    return list.sort((a, b) => dir * String(a[sort] ?? "").localeCompare(String(b[sort] ?? "")));
  }, [exercises, q, cat, muscle, equip, status, sort, sortDir]);

  const activeCount = exercises.filter((e) => e.isActive).length;

  return (
    <div style={{ minHeight: "100vh", background: "#f9fafb", fontFamily: "system-ui, sans-serif" }}>
      <div style={{ maxWidth: "1000px", margin: "0 auto", padding: "40px 24px 80px" }}>
        <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", marginBottom: "4px", flexWrap: "wrap", gap: "8px" }}>
          <h1 style={{ fontSize: "24px", fontWeight: 600, color: "#111827" }}>Exercise library</h1>
          <div style={{ display: "flex", gap: "12px", alignItems: "center" }}>
            <a href="/admin" style={{ fontSize: "13px", color: "#F28500" }}>← Users</a>
            <span style={{ fontSize: "13px", color: "#6b7280" }}>{activeCount} active / {exercises.length} total</span>
            <a href="/admin/library/new" style={addBtn}>+ New exercise</a>
          </div>
        </div>
        <p style={{ color: "#6b7280", fontSize: "14px", marginBottom: "20px" }}>
          The closed vocabulary the AI and users select from. Deactivate to retire an exercise without breaking history.
        </p>

        {error && <div style={errorBox}>{error}</div>}

        {suggestions.length > 0 && (
          <div style={{ ...tableCard, marginBottom: "16px", padding: "14px 18px" }}>
            <div style={{ fontSize: "13px", fontWeight: 600, color: "#111827", marginBottom: "8px" }}>Suggested additions (from AI gaps)</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
              {suggestions.map((s) => (
                <a key={s.text} href={`/admin/library/new?name=${encodeURIComponent(s.text)}`}
                  style={{ background: "#fff7ed", border: "1px solid #fed7aa", color: "#9a3412", borderRadius: "999px", padding: "6px 12px", fontSize: "12px", textDecoration: "none" }}>
                  {s.text} <span style={{ color: "#c2662d" }}>×{s.count}</span>
                </a>
              ))}
            </div>
          </div>
        )}

        {/* Filters + sort */}
        <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginBottom: "14px", alignItems: "center" }}>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name…" style={{ ...input, flex: "1 1 200px" }} />
          <select value={cat} onChange={(e) => setCat(e.target.value)} style={input}><option value="">All categories</option>{categories.map((c) => <option key={c} value={c}>{c}</option>)}</select>
          <select value={muscle} onChange={(e) => setMuscle(e.target.value)} style={input}><option value="">All muscles</option>{muscles.map((m) => <option key={m} value={m}>{m}</option>)}</select>
          <select value={equip} onChange={(e) => setEquip(e.target.value)} style={input}><option value="">All equipment</option>{equipment.map((eq) => <option key={eq} value={eq}>{eq}</option>)}</select>
          <select value={status} onChange={(e) => setStatus(e.target.value as typeof status)} style={input}><option value="all">All</option><option value="active">Active</option><option value="inactive">Inactive</option></select>
          <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)} style={input}><option value="name">Sort: Name</option><option value="category">Sort: Category</option><option value="muscleGroup">Sort: Muscle</option></select>
          <button onClick={() => setSortDir((d) => (d === "asc" ? "desc" : "asc"))} style={{ ...input, cursor: "pointer", width: "44px", textAlign: "center" }}>{sortDir === "asc" ? "↑" : "↓"}</button>
        </div>

        {loading ? (
          <p style={{ color: "#9ca3af", fontSize: "14px" }}>Loading…</p>
        ) : (
          <>
            <div style={{ fontSize: "12px", color: "#9ca3af", marginBottom: "6px" }}>{filtered.length} shown</div>
            <div style={tableCard}>
              <div style={{ ...row, fontWeight: 600, color: "#6b7280", fontSize: "12px", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                <span style={{ flex: 2 }}>Name</span>
                <span style={{ flex: 1 }}>Category</span>
                <span style={{ flex: 1 }}>Muscle</span>
                <span style={{ flex: 1 }}>Equipment</span>
                <span style={{ flex: "0 0 50px", textAlign: "center" }}>Video</span>
                <span style={{ flex: "0 0 90px", textAlign: "right" }}>Status</span>
              </div>
              {filtered.map((ex) => (
                <div key={ex.id} style={row}>
                  <span style={{ flex: 2, color: "#111827", fontWeight: 500 }} title={ex.instructions ?? ""}>{ex.name}</span>
                  <span style={{ flex: 1, color: "#6b7280" }}>{ex.category ?? "—"}</span>
                  <span style={{ flex: 1, color: "#6b7280" }}>{ex.muscleGroup ?? "—"}</span>
                  <span style={{ flex: 1, color: "#6b7280" }}>{ex.equipment ?? "—"}</span>
                  <span style={{ flex: "0 0 50px", textAlign: "center" }}>{ex.videoUrl ? <a href={ex.videoUrl} target="_blank" rel="noreferrer" style={{ color: "#F28500" }}>▶</a> : <span style={{ color: "#d1d5db" }}>—</span>}</span>
                  <span style={{ flex: "0 0 90px", textAlign: "right" }}>
                    <button onClick={() => toggleActive(ex)}
                      style={{ background: ex.isActive ? "rgba(22,163,74,0.1)" : "transparent", border: "1px solid", borderColor: ex.isActive ? "rgba(22,163,74,0.4)" : "#d1d5db", color: ex.isActive ? "#16a34a" : "#9ca3af", borderRadius: "6px", padding: "4px 10px", fontSize: "12px", cursor: "pointer" }}>
                      {ex.isActive ? "Active" : "Inactive"}
                    </button>
                  </span>
                </div>
              ))}
              {filtered.length === 0 && <div style={{ ...row, color: "#9ca3af" }}>No exercises match those filters.</div>}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

const tableCard: React.CSSProperties = { background: "#fff", border: "1px solid #e5e7eb", borderRadius: "12px", overflow: "hidden" };
const row: React.CSSProperties = { display: "flex", alignItems: "center", gap: "12px", padding: "11px 18px", borderBottom: "1px solid #f3f4f6", fontSize: "14px" };
const input: React.CSSProperties = { padding: "8px 10px", border: "1px solid #d1d5db", borderRadius: "6px", fontSize: "13px", boxSizing: "border-box", fontFamily: "inherit", background: "#fff" };
const addBtn: React.CSSProperties = { background: "#F28500", color: "#fff", borderRadius: "6px", padding: "8px 14px", fontSize: "13px", fontWeight: 600, textDecoration: "none" };
const errorBox: React.CSSProperties = { background: "rgba(220,38,38,0.08)", border: "1px solid rgba(220,38,38,0.25)", borderRadius: "6px", padding: "12px 14px", color: "#dc2626", fontSize: "13px", marginBottom: "16px" };

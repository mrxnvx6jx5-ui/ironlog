"use client";

import { useCallback, useEffect, useState } from "react";

type LibExercise = {
  id: string;
  name: string;
  category: string | null;
  muscleGroup: string | null;
  equipment: string | null;
  isActive: boolean;
};
type Suggestion = { text: string; count: number; lastSeen: string };

export default function AdminLibraryPage() {
  const [exercises, setExercises] = useState<LibExercise[]>([]);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [category, setCategory] = useState("");
  const [muscleGroup, setMuscleGroup] = useState("");
  const [equipment, setEquipment] = useState("");
  const [saving, setSaving] = useState(false);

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

  async function addExercise(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true); setError(null);
    const res = await fetch("/api/admin/library", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: name.trim(),
        category: category.trim() || null,
        muscleGroup: muscleGroup.trim() || null,
        equipment: equipment.trim() || null,
      }),
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setError(d.error || "Failed to add exercise");
      setSaving(false);
      return;
    }
    setName(""); setCategory(""); setMuscleGroup(""); setEquipment("");
    setSaving(false);
    await load();
  }

  async function toggleActive(ex: LibExercise) {
    const res = await fetch("/api/admin/library", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: ex.id, isActive: !ex.isActive }),
    });
    if (res.ok) setExercises((prev) => prev.map((x) => (x.id === ex.id ? { ...x, isActive: !x.isActive } : x)));
  }

  const activeCount = exercises.filter((e) => e.isActive).length;

  return (
    <div style={{ minHeight: "100vh", background: "#f9fafb", fontFamily: "system-ui, sans-serif" }}>
      <div style={{ maxWidth: "920px", margin: "0 auto", padding: "40px 24px 80px" }}>
        <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", marginBottom: "4px" }}>
          <h1 style={{ fontSize: "24px", fontWeight: 600, color: "#111827" }}>Exercise library</h1>
          <div style={{ display: "flex", gap: "12px", alignItems: "baseline" }}>
            <a href="/admin" style={{ fontSize: "13px", color: "#F28500" }}>← Users</a>
            <span style={{ fontSize: "13px", color: "#6b7280" }}>{activeCount} active / {exercises.length} total</span>
          </div>
        </div>
        <p style={{ color: "#6b7280", fontSize: "14px", marginBottom: "24px" }}>
          The closed vocabulary the AI and users select from. Deactivate to retire an exercise without breaking history.
        </p>

        {error && <div style={errorBox}>{error}</div>}

        {/* Suggested additions from AI-reported gaps */}
        {suggestions.length > 0 && (
          <div style={{ ...tableCard, marginBottom: "20px", padding: "16px 18px" }}>
            <div style={{ fontSize: "13px", fontWeight: 600, color: "#111827", marginBottom: "8px" }}>Suggested additions (from AI gaps)</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
              {suggestions.map((s) => (
                <button key={s.text} onClick={() => setName(s.text)} title="Click to prefill the add form"
                  style={{ background: "#fff7ed", border: "1px solid #fed7aa", color: "#9a3412", borderRadius: "999px", padding: "6px 12px", fontSize: "12px", cursor: "pointer" }}>
                  {s.text} <span style={{ color: "#c2662d" }}>×{s.count}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Add form */}
        <form onSubmit={addExercise} style={{ ...tableCard, marginBottom: "20px", padding: "16px 18px", display: "grid", gridTemplateColumns: "2fr 1fr 1fr 1fr auto", gap: "8px", alignItems: "center" }}>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Exercise name *" required style={input} />
          <input value={category} onChange={(e) => setCategory(e.target.value)} placeholder="category" style={input} />
          <input value={muscleGroup} onChange={(e) => setMuscleGroup(e.target.value)} placeholder="muscle" style={input} />
          <input value={equipment} onChange={(e) => setEquipment(e.target.value)} placeholder="equipment" style={input} />
          <button type="submit" disabled={saving || !name.trim()} style={addBtn}>{saving ? "Adding…" : "Add"}</button>
        </form>

        {loading ? (
          <p style={{ color: "#9ca3af", fontSize: "14px" }}>Loading…</p>
        ) : (
          <div style={tableCard}>
            <div style={{ ...row, fontWeight: 600, color: "#6b7280", fontSize: "12px", textTransform: "uppercase", letterSpacing: "0.04em" }}>
              <span style={{ flex: 2 }}>Name</span>
              <span style={{ flex: 1 }}>Muscle</span>
              <span style={{ flex: 1 }}>Equipment</span>
              <span style={{ flex: 1, textAlign: "right" }}>Status</span>
            </div>
            {exercises.map((ex) => (
              <div key={ex.id} style={row}>
                <span style={{ flex: 2, color: "#111827", fontWeight: 500 }}>{ex.name}</span>
                <span style={{ flex: 1, color: "#6b7280" }}>{ex.muscleGroup ?? "—"}</span>
                <span style={{ flex: 1, color: "#6b7280" }}>{ex.equipment ?? "—"}</span>
                <span style={{ flex: 1, textAlign: "right" }}>
                  <button onClick={() => toggleActive(ex)}
                    style={{ background: ex.isActive ? "rgba(22,163,74,0.1)" : "transparent", border: "1px solid", borderColor: ex.isActive ? "rgba(22,163,74,0.4)" : "#d1d5db", color: ex.isActive ? "#16a34a" : "#9ca3af", borderRadius: "6px", padding: "4px 10px", fontSize: "12px", cursor: "pointer" }}>
                    {ex.isActive ? "Active" : "Inactive"}
                  </button>
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

const tableCard: React.CSSProperties = { background: "#fff", border: "1px solid #e5e7eb", borderRadius: "12px", overflow: "hidden" };
const row: React.CSSProperties = { display: "flex", alignItems: "center", gap: "12px", padding: "12px 18px", borderBottom: "1px solid #f3f4f6", fontSize: "14px" };
const input: React.CSSProperties = { width: "100%", padding: "8px 10px", border: "1px solid #d1d5db", borderRadius: "6px", fontSize: "13px", boxSizing: "border-box", fontFamily: "inherit" };
const addBtn: React.CSSProperties = { background: "#F28500", color: "#fff", border: "none", borderRadius: "6px", padding: "9px 16px", fontSize: "13px", fontWeight: 600, cursor: "pointer" };
const errorBox: React.CSSProperties = { background: "rgba(220,38,38,0.08)", border: "1px solid rgba(220,38,38,0.25)", borderRadius: "6px", padding: "12px 14px", color: "#dc2626", fontSize: "13px", marginBottom: "16px" };

"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Button, Link, Tag } from "@/components/ds";
import Notice from "@/components/app/Notice";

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
    <div style={{ minHeight: "100vh", background: "var(--color-bg-canvas)", fontFamily: "var(--font-body)" }}>
      <div style={{ maxWidth: "1000px", margin: "0 auto", padding: "var(--space-6) var(--space-4) var(--space-10)" }}>
        <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", marginBottom: "var(--space-1)", flexWrap: "wrap", gap: "var(--space-2)" }}>
          <h1 style={{ fontFamily: "var(--font-display)", fontSize: "var(--text-h1-size)", fontWeight: "var(--text-h1-weight)", lineHeight: "var(--text-h1-line)", color: "var(--color-text-primary)" }}>Exercise library</h1>
          <div style={{ display: "flex", gap: "12px", alignItems: "center" }}>
            <Link href="/admin" style={{ fontSize: "var(--text-label-size)" }}>Users</Link>
            <span style={meta}>{activeCount} active / {exercises.length} total</span>
            <Button variant="primary" size="sm" href="/admin/library/new">New exercise</Button>
          </div>
        </div>
        <p style={{ color: "var(--color-text-secondary)", fontSize: "var(--text-body-size)", marginBottom: "var(--gap-section)" }}>
          The closed vocabulary the AI and users select from. Deactivate to retire an exercise without breaking history.
        </p>

        {error && <Notice tone="danger">{error}</Notice>}

        {suggestions.length > 0 && (
          <div style={{ ...tableCard, marginBottom: "var(--space-3)", padding: "14px 18px" }}>
            <div style={{ ...meta, marginBottom: "var(--space-2)" }}>SUGGESTED ADDITIONS · FROM AI GAPS</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-2)" }}>
              {suggestions.map((s) => (
                <a
                  key={s.text}
                  href={`/admin/library/new?name=${encodeURIComponent(s.text)}`}
                  style={{ textDecoration: "none" }}
                >
                  <Tag tone="ochre" size="sm" style={{ cursor: "pointer" }}>
                    {s.text}&nbsp;<span style={{ opacity: 0.7 }}>×{s.count}</span>
                  </Tag>
                </a>
              ))}
            </div>
          </div>
        )}

        {/* Filters + sort */}
        <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-2)", marginBottom: "14px", alignItems: "center" }}>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name…" style={{ ...input, flex: "1 1 200px" }} />
          <select value={cat} onChange={(e) => setCat(e.target.value)} style={input}><option value="">All categories</option>{categories.map((c) => <option key={c} value={c}>{c}</option>)}</select>
          <select value={muscle} onChange={(e) => setMuscle(e.target.value)} style={input}><option value="">All muscles</option>{muscles.map((m) => <option key={m} value={m}>{m}</option>)}</select>
          <select value={equip} onChange={(e) => setEquip(e.target.value)} style={input}><option value="">All equipment</option>{equipment.map((eq) => <option key={eq} value={eq}>{eq}</option>)}</select>
          <select value={status} onChange={(e) => setStatus(e.target.value as typeof status)} style={input}><option value="all">All</option><option value="active">Active</option><option value="inactive">Inactive</option></select>
          <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)} style={input}><option value="name">Sort: Name</option><option value="category">Sort: Category</option><option value="muscleGroup">Sort: Muscle</option></select>
          <button type="button" onClick={() => setSortDir((d) => (d === "asc" ? "desc" : "asc"))} aria-label={`Sort ${sortDir === "asc" ? "descending" : "ascending"}`} style={{ ...input, cursor: "pointer", width: "44px", textAlign: "center" }}>{sortDir === "asc" ? "↑" : "↓"}</button>
        </div>

        {loading ? (
          <p style={{ color: "var(--color-text-muted)", fontSize: "var(--text-body-sm-size)" }}>Loading…</p>
        ) : (
          <>
            <div style={{ ...meta, marginBottom: "6px" }}>{filtered.length} SHOWN</div>
            <div style={tableCard}>
              <div style={{ ...row, ...meta, textTransform: "uppercase" }}>
                <span style={{ flex: 2 }}>Name</span>
                <span style={{ flex: 1 }}>Category</span>
                <span style={{ flex: 1 }}>Muscle</span>
                <span style={{ flex: 1 }}>Equipment</span>
                <span style={{ flex: "0 0 50px", textAlign: "center" }}>Video</span>
                <span style={{ flex: "0 0 90px", textAlign: "right" }}>Status</span>
              </div>
              {filtered.map((ex) => (
                <div key={ex.id} style={row}>
                  <span style={{ flex: 2, color: "var(--color-text-primary)", fontWeight: 500 }} title={ex.instructions ?? ""}>{ex.name}</span>
                  <span style={{ flex: 1, color: "var(--color-text-secondary)" }}>{ex.category ?? "—"}</span>
                  <span style={{ flex: 1, color: "var(--color-text-secondary)" }}>{ex.muscleGroup ?? "—"}</span>
                  <span style={{ flex: 1, color: "var(--color-text-secondary)" }}>{ex.equipment ?? "—"}</span>
                  <span style={{ flex: "0 0 50px", textAlign: "center" }}>
                    {ex.videoUrl
                      ? <Link href={ex.videoUrl} target="_blank" rel="noreferrer" style={{ fontSize: "var(--text-eyebrow-size)" }}>Watch</Link>
                      : <span style={{ color: "var(--color-border-strong)" }}>—</span>}
                  </span>
                  <span style={{ flex: "0 0 90px", textAlign: "right" }}>
                    <button
                      type="button"
                      onClick={() => toggleActive(ex)}
                      aria-label={`${ex.isActive ? "Deactivate" : "Activate"} ${ex.name}`}
                      style={{ background: "transparent", border: "none", padding: 0, cursor: "pointer" }}
                    >
                      <Tag tone={ex.isActive ? "success" : "neutral"} size="sm">
                        {ex.isActive ? "Active" : "Inactive"}
                      </Tag>
                    </button>
                  </span>
                </div>
              ))}
              {filtered.length === 0 && <div style={{ ...row, color: "var(--color-text-muted)" }}>No exercises match those filters.</div>}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

const tableCard: React.CSSProperties = { background: "var(--color-bg-page)", border: "var(--border-hairline)", borderRadius: "var(--radius-lg)", boxShadow: "var(--shadow-card)", overflow: "hidden" };
const row: React.CSSProperties = { display: "flex", alignItems: "center", gap: "12px", padding: "11px 18px", borderBottom: "var(--border-hairline)", fontSize: "var(--text-body-sm-size)" };
const input: React.CSSProperties = { padding: "10px 12px", border: "var(--border-default)", borderRadius: "var(--radius-sm)", fontSize: "var(--text-label-size)", boxSizing: "border-box", fontFamily: "var(--font-body)", color: "var(--color-text-primary)", background: "var(--color-bg-page)", outline: "none", transition: "var(--transition-colors)" };
const meta: React.CSSProperties = { fontFamily: "var(--font-mono)", fontSize: "var(--text-meta-size)", letterSpacing: "var(--text-meta-tracking)", color: "var(--color-text-muted)" };

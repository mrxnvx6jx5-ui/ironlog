"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Button, Link, Tag } from "@/components/ds";
import Notice from "@/components/app/Notice";
import { eyebrow as meta, field as input } from "@/components/ds/text";
import { FEATURE_VIDEOS_ENABLED } from "@/lib/feature-flags";
import { TRAINING_TYPES, trainingTypeLabel, type TrainingTypeId } from "@/lib/programs/training-types";
import type { LibraryExercise as LibExercise } from "@/components/app/admin/LibraryExerciseForm";

type Suggestion = { text: string; count: number; lastSeen: string };
type Status = LibExercise["status"];

const PAGE_SIZE = 50;
const STATUS_LABEL: Record<Status, string> = { available: "Available", inactive: "Inactive", archived: "Archived" };
const STATUS_TONE: Record<Status, "success" | "neutral" | "ochre"> = { available: "success", inactive: "neutral", archived: "ochre" };

export default function AdminLibraryPage() {
  const [exercises, setExercises] = useState<LibExercise[]>([]);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [q, setQ] = useState("");
  const [status, setStatus] = useState<Status>("available");
  const [type, setType] = useState<TrainingTypeId | "">("");
  const [source, setSource] = useState<string>("");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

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

  // Reset to the first page of results whenever a filter changes — "show
  // more" only ever extends the CURRENT filter's results.
  useEffect(() => { setVisibleCount(PAGE_SIZE); }, [q, status, type, source]);

  async function toggleActive(ex: LibExercise) {
    setConfirmingId(null);
    setTogglingId(ex.id);
    setActionError(null);
    const res = await fetch("/api/admin/library", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: ex.id, isActive: !ex.isActive }),
    });
    if (res.ok) {
      const updated = await res.json();
      setExercises((prev) => prev.map((x) => (x.id === ex.id ? updated : x)));
    } else {
      // docs/admin-ui.md finding #11: "A failure shows nothing" — this is the fix.
      const d = await res.json().catch(() => ({}));
      setActionError(d.error || `Could not ${ex.isActive ? "deactivate" : "activate"} ${ex.name}.`);
    }
    setTogglingId(null);
  }

  const counts = useMemo(() => {
    const c: Record<Status, number> = { available: 0, inactive: 0, archived: 0 };
    for (const e of exercises) c[e.status]++;
    return c;
  }, [exercises]);

  const sources = useMemo(
    () => Array.from(new Set(exercises.map((e) => e.source ?? "unknown"))).sort(),
    [exercises],
  );

  const filtered = useMemo(() => {
    const ql = q.trim().toLowerCase();
    return exercises.filter((e) =>
      (!ql || e.name.toLowerCase().includes(ql) || (e.previousName ?? "").toLowerCase().includes(ql)) &&
      e.status === status &&
      (!type || e.types.includes(type)) &&
      (!source || (e.source ?? "unknown") === source)
    );
  }, [exercises, q, status, type, source]);

  const visible = filtered.slice(0, visibleCount);

  // "hide any that exactly match an available exercise" (docs/admin-ui.md).
  const availableNames = useMemo(
    () => new Set(exercises.filter((e) => e.status === "available").map((e) => e.name.toLowerCase())),
    [exercises],
  );
  const visibleSuggestions = suggestions.filter((s) => !availableNames.has(s.text.toLowerCase()));

  return (
    <div style={{ minHeight: "100dvh", background: "var(--color-bg-canvas)", fontFamily: "var(--font-body)" }}>
      <div style={{ maxWidth: "1000px", margin: "0 auto", padding: "var(--space-6) var(--space-4) var(--space-10)" }}>
        <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", marginBottom: "var(--space-1)", flexWrap: "wrap", gap: "var(--space-2)" }}>
          <h1 style={{ fontFamily: "var(--font-display)", fontSize: "var(--text-h1-size)", fontWeight: "var(--text-h1-weight)", lineHeight: "var(--text-h1-line)", color: "var(--color-text-primary)" }}>Exercise library</h1>
          <div style={{ display: "flex", gap: "12px", alignItems: "center" }}>
            <Link href="/admin" style={{ fontSize: "var(--text-label-size)" }}>Users</Link>
            <Button variant="primary" size="sm" href="/admin/library/new">New exercise</Button>
          </div>
        </div>
        <p style={{ color: "var(--color-text-secondary)", fontSize: "var(--text-body-size)", marginBottom: "var(--gap-section)" }}>
          The closed vocabulary the AI and users select from. Deactivate to retire an exercise without breaking history.
        </p>

        {error && <Notice tone="danger">{error}</Notice>}
        {actionError && <Notice tone="danger">{actionError}</Notice>}

        {visibleSuggestions.length > 0 && (
          <div style={{ ...tableCard, marginBottom: "var(--space-3)", padding: "14px 18px" }}>
            <div style={{ ...meta, marginBottom: "var(--space-2)" }}>SUGGESTED ADDITIONS · FROM AI GAPS</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-2)" }}>
              {visibleSuggestions.map((s) => (
                <a key={s.text} href={`/admin/library/new?name=${encodeURIComponent(s.text)}`} style={{ textDecoration: "none" }}>
                  <Tag tone="ochre" size="sm" style={{ cursor: "pointer" }}>
                    {s.text}&nbsp;<span style={{ opacity: 0.7 }}>×{s.count} · last {new Date(s.lastSeen).toLocaleDateString("en-AU")}</span>
                  </Tag>
                </a>
              ))}
            </div>
          </div>
        )}

        {/* Status tabs — Available by default, each with its own count. */}
        <div style={{ display: "flex", gap: "var(--space-2)", marginBottom: "14px", flexWrap: "wrap" }}>
          {(["available", "inactive", "archived"] as Status[]).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatus(s)}
              aria-pressed={status === s}
              style={statusTab(status === s)}
            >
              {STATUS_LABEL[s]} ({counts[s]})
            </button>
          ))}
        </div>

        {/* Filters */}
        <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-2)", marginBottom: "14px", alignItems: "center" }}>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name (including old names)…" style={{ ...input, flex: "1 1 220px" }} />
          <select value={type} onChange={(e) => setType(e.target.value as TrainingTypeId | "")} style={input}>
            <option value="">All exercise types</option>
            {TRAINING_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
          </select>
          <select value={source} onChange={(e) => setSource(e.target.value)} style={input}>
            <option value="">All sources</option>
            {sources.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>

        {loading ? (
          <p style={{ color: "var(--color-text-muted)", fontSize: "var(--text-body-sm-size)" }}>Loading…</p>
        ) : (
          <>
            <div style={{ ...meta, marginBottom: "6px" }}>{filtered.length} MATCH{filtered.length === 1 ? "" : "ES"}</div>
            {visible.map((ex) => (
              <div key={ex.id} style={card}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "var(--space-2)", flexWrap: "wrap" }}>
                  <div style={{ minWidth: 0 }}>
                    <Link href={`/admin/library/${ex.id}`} style={{ fontSize: "15px", fontWeight: 600 }}>{ex.name}</Link>
                    {ex.previousName && (
                      <div style={{ ...meta, marginTop: "2px" }}>PREVIOUSLY: {ex.previousName.toUpperCase()}</div>
                    )}
                  </div>
                  {confirmingId === ex.id ? (
                    <span style={{ display: "flex", gap: "6px" }}>
                      <Button variant="danger" size="sm" onClick={() => toggleActive(ex)} disabled={togglingId === ex.id}>
                        {togglingId === ex.id ? "Working…" : `Confirm ${ex.isActive ? "deactivate" : "activate"}`}
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => setConfirmingId(null)}>Cancel</Button>
                    </span>
                  ) : ex.status === "archived" ? (
                    <Tag tone={STATUS_TONE[ex.status]} size="sm">{STATUS_LABEL[ex.status]}</Tag>
                  ) : (
                    <button type="button" onClick={() => setConfirmingId(ex.id)} aria-label={`${ex.isActive ? "Deactivate" : "Activate"} ${ex.name}`} style={{ background: "transparent", border: "none", padding: 0, cursor: "pointer" }}>
                      <Tag tone={STATUS_TONE[ex.status]} size="sm">{STATUS_LABEL[ex.status]}</Tag>
                    </button>
                  )}
                </div>

                <div style={{ ...meta, marginTop: "6px" }}>
                  {[ex.category, ex.muscleGroup, ex.equipment, ex.source ? `SOURCE: ${ex.source}` : null].filter(Boolean).join(" · ").toUpperCase()}
                </div>

                <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", marginTop: "8px", alignItems: "center" }}>
                  {ex.types.map((t) => <Tag key={t} tone="ochre" size="sm">{trainingTypeLabel(t)}</Tag>)}
                  {ex.status === "available" && ex.types.length === 0 && (
                    <Tag tone="danger" size="sm">Not used in generated programs</Tag>
                  )}
                  {ex.cues && <Tag tone="neutral" size="sm">Cues</Tag>}
                  {ex.hasArtwork && <Tag tone="neutral" size="sm">Artwork</Tag>}
                  {FEATURE_VIDEOS_ENABLED && ex.videoUrl && (
                    <Link href={ex.videoUrl} target="_blank" rel="noreferrer" style={{ fontSize: "var(--text-eyebrow-size)" }}>Watch video</Link>
                  )}
                </div>
              </div>
            ))}
            {filtered.length === 0 && (
              <div style={{ ...card, color: "var(--color-text-muted)" }}>No exercises match those filters.</div>
            )}
            {visibleCount < filtered.length && (
              <Button variant="outline" fullWidth onClick={() => setVisibleCount((n) => n + PAGE_SIZE)} style={{ marginTop: "var(--space-2)" }}>
                Show more ({filtered.length - visibleCount} more)
              </Button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function statusTab(active: boolean): React.CSSProperties {
  return {
    padding: "10px 16px",
    minHeight: "48px",
    borderRadius: "var(--radius-full)",
    border: active ? "1px solid var(--ochre)" : "1px solid var(--color-border-strong)",
    background: active ? "var(--ochre)" : "var(--color-bg-page)",
    color: active ? "var(--bark-950)" : "var(--color-text-secondary)",
    fontFamily: "var(--font-body)",
    fontSize: "var(--text-label-size)",
    fontWeight: 600,
    cursor: "pointer",
    transition: "var(--transition-colors)",
  };
}

const tableCard: React.CSSProperties = { background: "var(--color-bg-page)", border: "var(--border-hairline)", borderRadius: "var(--radius-lg)", boxShadow: "var(--shadow-card)", overflow: "hidden" };
const card: React.CSSProperties = { background: "var(--color-bg-page)", border: "var(--border-hairline)", borderRadius: "var(--radius-md)", boxShadow: "var(--shadow-card)", padding: "12px 16px", marginBottom: "var(--space-2)" };

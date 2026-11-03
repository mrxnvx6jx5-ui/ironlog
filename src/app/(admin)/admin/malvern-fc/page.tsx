"use client";

import { useEffect, useState } from "react";
import { Button, Input, Link, Textarea } from "@/components/ds";
import Notice from "@/components/app/Notice";
import { eyebrow as meta } from "@/components/ds/text";
import { EMPTY_MALVERN_FC, type MalvernFcContent, type MalvernFcExercise, type MalvernFcSection } from "@/lib/malvern-fc";

const EMPTY_EXERCISE: MalvernFcExercise = { name: "", sets: "", reps: "", notes: "" };

/**
 * The one admin page that edits something everyone sees the same copy of —
 * see lib/malvern-fc.ts. Saving fully replaces the published session; there
 * is no draft/publish split and no history, because a new week overwrites
 * the last one rather than joining a list nobody asked to see.
 *
 * Hamish's usual path here is asking Claude Code to push a week via
 * scripts/publish-malvern-fc.ts, not typing it in by hand — this page exists
 * so he can also amend it directly without that round trip.
 */
export default function AdminMalvernFcPage() {
  const [content, setContent] = useState<MalvernFcContent>(EMPTY_MALVERN_FC);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    fetch("/api/admin/malvern-fc")
      .then(async (res) => {
        if (!res.ok) {
          const d = await res.json().catch(() => ({}));
          setError(d.error || "Could not load Malvern FC.");
          return;
        }
        setContent(await res.json());
      })
      .catch(() => setError("Could not load Malvern FC."))
      .finally(() => setLoading(false));
  }, []);

  function updateSection(i: number, patch: Partial<MalvernFcSection>) {
    setContent((c) => ({ ...c, sections: c.sections.map((s, idx) => (idx === i ? { ...s, ...patch } : s)) }));
  }
  function updateExercise(i: number, j: number, patch: Partial<MalvernFcExercise>) {
    setContent((c) => ({
      ...c,
      sections: c.sections.map((s, idx) =>
        idx === i ? { ...s, exercises: s.exercises.map((e, jdx) => (jdx === j ? { ...e, ...patch } : e)) } : s,
      ),
    }));
  }
  function addSection() {
    setContent((c) => ({ ...c, sections: [...c.sections, { name: "", exercises: [{ ...EMPTY_EXERCISE }] }] }));
  }
  function removeSection(i: number) {
    setContent((c) => ({ ...c, sections: c.sections.filter((_, idx) => idx !== i) }));
  }
  function addExercise(i: number) {
    setContent((c) => ({
      ...c,
      sections: c.sections.map((s, idx) => (idx === i ? { ...s, exercises: [...s.exercises, { ...EMPTY_EXERCISE }] } : s)),
    }));
  }
  function removeExercise(i: number, j: number) {
    setContent((c) => ({
      ...c,
      sections: c.sections.map((s, idx) => (idx === i ? { ...s, exercises: s.exercises.filter((_, jdx) => jdx !== j) } : s)),
    }));
  }

  async function save() {
    setSaving(true);
    setError(null);
    setSaved(false);
    const res = await fetch("/api/admin/malvern-fc", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        weekLabel: content.weekLabel?.trim() || null,
        notes: content.notes?.trim() || null,
        // A section/exercise with no name is noise, not content — dropped on
        // save rather than published as a blank card.
        sections: content.sections
          .filter((s) => s.name.trim())
          .map((s) => ({ ...s, exercises: s.exercises.filter((e) => e.name.trim()) })),
      }),
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setError(d.error || "Could not save.");
      setSaving(false);
      return;
    }
    setContent(await res.json());
    setSaving(false);
    setSaved(true);
  }

  return (
    <div style={{ minHeight: "100vh", background: "var(--color-bg-canvas)", fontFamily: "var(--font-body)" }}>
      <div style={{ maxWidth: "680px", margin: "0 auto", padding: "var(--space-6) var(--space-4) var(--space-10)" }}>
        <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", marginBottom: "var(--gap-section)", gap: "var(--space-3)" }}>
          <h1 style={{ fontFamily: "var(--font-display)", fontSize: "var(--text-h1-size)", fontWeight: "var(--text-h1-weight)", lineHeight: "var(--text-h1-line)", color: "var(--color-text-primary)" }}>
            Malvern FC
          </h1>
          <div style={{ display: "flex", gap: "12px", alignItems: "baseline" }}>
            <Link href="/admin/malvern-fc/rules" style={{ fontSize: "var(--text-label-size)" }}>Generation rules</Link>
            <Link href="/admin" style={{ fontSize: "var(--text-label-size)" }}>Admin console</Link>
          </div>
        </div>
        <p style={{ color: "var(--color-text-secondary)", fontSize: "var(--text-body-size)", marginBottom: "var(--space-4)" }}>
          What every signed-in athlete sees on the Malvern FC page right now. Saving replaces it immediately — there&rsquo;s no draft or history.
        </p>

        {error && <Notice tone="danger">{error}</Notice>}
        {saved && <Notice tone="success">Published.</Notice>}

        {loading ? (
          <p style={{ color: "var(--color-text-muted)", fontSize: "var(--text-body-sm-size)" }}>Loading…</p>
        ) : (
          <>
            <Input
              label="This week's label"
              placeholder="e.g. Week of 4 Nov"
              value={content.weekLabel ?? ""}
              onChange={(e) => setContent((c) => ({ ...c, weekLabel: e.target.value }))}
              wrapperStyle={{ marginBottom: "var(--space-3)" }}
            />
            <Textarea
              label="Notes"
              placeholder="Anything to say before the session breakdown — meeting point, what to bring, focus for the week."
              rows={3}
              value={content.notes ?? ""}
              onChange={(e) => setContent((c) => ({ ...c, notes: e.target.value }))}
              wrapperStyle={{ marginBottom: "var(--space-4)" }}
            />

            <div style={{ ...meta, marginBottom: "var(--space-2)" }}>SESSION</div>
            {content.sections.map((section, i) => (
              <div key={i} style={sectionCard}>
                <div style={{ display: "flex", gap: "var(--space-2)", alignItems: "center", marginBottom: "var(--space-2)" }}>
                  <Input
                    value={section.name}
                    onChange={(e) => updateSection(i, { name: e.target.value })}
                    placeholder="Section name — e.g. Warm-up, Main circuit, Finisher"
                    wrapperStyle={{ flex: 1 }}
                  />
                  <Button variant="ghost" size="sm" onClick={() => removeSection(i)} style={{ color: "var(--color-status-danger)" }}>
                    Remove
                  </Button>
                </div>

                {section.exercises.map((ex, j) => (
                  <div key={j} style={exerciseRow}>
                    <Input
                      value={ex.name}
                      onChange={(e) => updateExercise(i, j, { name: e.target.value })}
                      placeholder="Exercise"
                      wrapperStyle={{ flex: "2 1 160px" }}
                    />
                    <Input
                      value={ex.sets}
                      onChange={(e) => updateExercise(i, j, { sets: e.target.value })}
                      placeholder="Sets"
                      wrapperStyle={{ flex: "1 1 64px" }}
                    />
                    <Input
                      value={ex.reps}
                      onChange={(e) => updateExercise(i, j, { reps: e.target.value })}
                      placeholder="Reps"
                      wrapperStyle={{ flex: "1 1 80px" }}
                    />
                    <Input
                      value={ex.notes}
                      onChange={(e) => updateExercise(i, j, { notes: e.target.value })}
                      placeholder="Notes"
                      wrapperStyle={{ flex: "2 1 140px" }}
                    />
                    <Button variant="ghost" size="sm" onClick={() => removeExercise(i, j)} style={{ color: "var(--color-status-danger)" }}>
                      ✕
                    </Button>
                  </div>
                ))}
                <Button variant="outline" size="sm" onClick={() => addExercise(i)} style={{ marginTop: "var(--space-1)" }}>
                  Add exercise
                </Button>
              </div>
            ))}
            <Button variant="outline" size="sm" onClick={addSection} style={{ marginBottom: "var(--space-4)" }}>
              Add section
            </Button>

            <div>
              <Button onClick={save} disabled={saving}>
                {saving ? "Publishing…" : "Publish"}
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

const sectionCard: React.CSSProperties = {
  background: "var(--color-bg-page)",
  border: "var(--border-hairline)",
  borderRadius: "var(--radius-md)",
  padding: "var(--space-3)",
  marginBottom: "var(--space-3)",
};

const exerciseRow: React.CSSProperties = {
  display: "flex",
  gap: "var(--space-2)",
  alignItems: "center",
  marginBottom: "var(--space-2)",
  flexWrap: "wrap",
};

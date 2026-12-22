"use client";

import { useState } from "react";
import { useLibrary } from "@/lib/useLibrary";
import { micro } from "@/components/ds/text";

/**
 * A searchable multiselect over the active exercise library — the closed
 * vocabulary, not free text. Used for "exercises to avoid" so a selection
 * resolves to an exact LibraryExercise id the AI Coach can filter out of its
 * catalogue outright (src/app/api/ai/route.ts), rather than a free-text name
 * the model has to recognise and remember not to use.
 *
 * Search-to-add, same pattern as the in-workout library picker
 * (src/app/(dashboard)/log/page.tsx) — a filtered result list, click to add,
 * selected items shown as removable chips.
 */

export type ExercisePickerProps = {
  selectedIds: string[];
  onChange: (ids: string[]) => void;
  placeholder?: string;
};

export function ExercisePicker({ selectedIds, onChange, placeholder }: ExercisePickerProps) {
  const library = useLibrary();
  const [query, setQuery] = useState("");

  const byId = new Map((library ?? []).map((l) => [l.id, l]));
  const selected = selectedIds.map((id) => byId.get(id)).filter((l): l is NonNullable<typeof l> => !!l);

  const q = query.trim().toLowerCase();
  const results =
    q.length === 0
      ? []
      : (library ?? [])
          .filter((l) => !selectedIds.includes(l.id) && l.name.toLowerCase().includes(q))
          .slice(0, 8);

  function add(id: string) {
    onChange([...selectedIds, id]);
    setQuery("");
  }
  function remove(id: string) {
    onChange(selectedIds.filter((x) => x !== id));
  }

  return (
    <div>
      {selected.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginBottom: "var(--space-2)" }}>
          {selected.map((l) => (
            <span
              key={l.id}
              style={{
                display: "inline-flex", alignItems: "center", gap: "6px",
                padding: "6px 10px", borderRadius: "var(--radius-full)",
                background: "var(--color-bg-sunken)", border: "1px solid var(--color-border-strong)",
                fontFamily: "var(--font-body)", fontSize: "var(--text-label-size)", color: "var(--color-text-primary)",
              }}
            >
              {l.name}
              <button
                type="button"
                onClick={() => remove(l.id)}
                aria-label={`Remove ${l.name}`}
                style={{ background: "transparent", border: "none", cursor: "pointer", color: "var(--color-text-muted)", fontSize: "14px", lineHeight: 1, padding: 0 }}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}

      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={placeholder ?? (library === null ? "Loading library…" : "Search the library…")}
        disabled={library === null}
        aria-label="Search exercises"
        style={{
          width: "100%", padding: "10px 12px", border: "var(--border-default)", borderRadius: "var(--radius-sm)",
          fontFamily: "var(--font-body)", fontSize: "var(--text-label-size)", color: "var(--color-text-primary)",
          background: "var(--color-bg-page)", boxSizing: "border-box", outline: "none",
        }}
      />

      {results.length > 0 && (
        <div style={{ border: "var(--border-default)", borderRadius: "var(--radius-sm)", marginTop: "4px", overflow: "hidden" }}>
          {results.map((l) => (
            <button
              key={l.id}
              type="button"
              onClick={() => add(l.id)}
              style={{
                display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%",
                padding: "8px 12px", background: "var(--color-bg-page)", border: "none", borderBottom: "var(--border-hairline)",
                cursor: "pointer", textAlign: "left", fontFamily: "var(--font-body)",
              }}
            >
              <span style={{ fontSize: "var(--text-label-size)", color: "var(--color-text-primary)" }}>
                {l.name}
                {l.muscleGroup && <span style={{ ...micro, marginLeft: "6px" }}>{l.muscleGroup}</span>}
              </span>
              <span style={{ fontSize: "var(--text-eyebrow-size)", color: "var(--color-text-link)", fontWeight: 600, flexShrink: 0 }}>Add →</span>
            </button>
          ))}
        </div>
      )}
      {q.length > 0 && library !== null && results.length === 0 && (
        <p style={{ ...micro, marginTop: "4px" }}>No match in the library.</p>
      )}
    </div>
  );
}

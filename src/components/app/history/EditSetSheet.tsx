"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Button, Input } from "@/components/ds";
import Notice from "@/components/app/Notice";
import { eyebrow, muted } from "@/components/ds/text";
import type { FlaggedSet } from "@/lib/history/anomalies";
import { describeCorrection, explainFlag, heaviestAfter, weightFieldLabel } from "@/lib/history/edit-preview";

const LOAD_MIN = 0;
const LOAD_MAX = 1000;
const STALE_MESSAGE = "This set has changed since you opened it. Reload and try again.";

export type EditSetSheetSet = {
  id: string;
  setNumber: number;
  reps: number;
  load: number;
  originalLoad: number | null;
  loadConfirmedAt: string | null;
};

export type EditSetSheetProps = {
  exerciseName: string;
  /** ISO date of the workout this set was logged in. */
  date: string;
  workoutId: string;
  set: EditSetSheetSet;
  /** Null when this set isn't flagged. */
  flag: FlaggedSet | null;
  /** Other sets in the same workout, same exercise, currently logged at the
   *  same load, not yet corrected — eligible for "also change". */
  batchCandidates: Array<{ id: string; setNumber: number }>;
  /** This exercise's current all-time heaviest load, for the save preview. */
  heaviestLoad: number;
  /** Every non-warmup set logged for this exercise (id + load), so the save
   *  preview can recompute what the heaviest would become. */
  allLoads: ReadonlyArray<{ id?: string; load: number }>;
  onClose: () => void;
  /** Called after any successful save/confirm/restore — the caller refetches. */
  onSaved: () => void;
};

function parseWeight(text: string): number | null {
  const n = Number(text);
  if (text.trim() === "" || Number.isNaN(n)) return null;
  if (n < LOAD_MIN || n > LOAD_MAX) return null;
  return n;
}

export default function EditSetSheet({
  exerciseName,
  date,
  workoutId,
  set,
  flag,
  batchCandidates,
  heaviestLoad,
  allLoads,
  onClose,
  onSaved,
}: EditSetSheetProps) {
  const [weightText, setWeightText] = useState(String(set.load));
  const [alsoChangeOthers, setAlsoChangeOthers] = useState(false);
  const [saving, setSaving] = useState<"save" | "confirm" | "restore" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const dialogRef = useRef<HTMLDivElement>(null);
  const titleId = `edit-set-${set.id}-title`;

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key !== "Tab" || !dialogRef.current) return;
      const focusable = dialogRef.current.querySelectorAll<HTMLElement>(
        'button:not(:disabled), input:not(:disabled), [href], [tabindex]:not([tabindex="-1"])',
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, [onClose]);

  const newWeight = parseWeight(weightText);
  const changed = newWeight !== null && newWeight !== set.load;
  const label = weightFieldLabel(exerciseName);

  const targetIds = useMemo(
    () => new Set(alsoChangeOthers ? [set.id, ...batchCandidates.map((c) => c.id)] : [set.id]),
    [alsoChangeOthers, batchCandidates, set.id],
  );
  const preview = useMemo(() => {
    if (newWeight === null || !changed) return null;
    const after = heaviestAfter(allLoads, targetIds, newWeight);
    return describeCorrection(set.load, newWeight, heaviestLoad, after);
  }, [newWeight, changed, allLoads, targetIds, set.load, heaviestLoad]);

  async function patch(body: Record<string, unknown>): Promise<boolean> {
    setError(null);
    const res = await fetch(`/api/workouts/${workoutId}/sets`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (res.ok) return true;
    if (res.status === 409) {
      setError(STALE_MESSAGE);
      return false;
    }
    const data = await res.json().catch(() => ({}));
    setError(
      typeof data?.error === "string" && data.error
        ? data.error
        : "Could not save. Check your connection and try again.",
    );
    return false;
  }

  async function handleSave() {
    if (newWeight === null || !changed) return;
    setSaving("save");
    const ok = await patch({
      action: "correct",
      setIds: Array.from(targetIds),
      expectedLoad: set.load,
      newLoad: newWeight,
    });
    setSaving(null);
    if (ok) onSaved();
  }

  async function handleConfirm() {
    setSaving("confirm");
    const ok = await patch({ action: "confirm", setIds: [set.id], expectedLoad: set.load });
    setSaving(null);
    if (ok) onSaved();
  }

  async function handleRestore() {
    setSaving("restore");
    const ok = await patch({ action: "restore", setId: set.id, expectedLoad: set.load });
    setSaving(null);
    if (ok) onSaved();
  }

  const busy = saving !== null;

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "var(--color-overlay-scrim, rgba(0,0,0,0.4))",
        display: "flex",
        alignItems: "flex-end",
        justifyContent: "center",
        zIndex: 100,
      }}
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%",
          maxWidth: "480px",
          maxHeight: "90dvh",
          overflowY: "auto",
          background: "var(--color-bg-page)",
          borderRadius: "var(--radius-lg) var(--radius-lg) 0 0",
          padding: "var(--space-4)",
          paddingBottom: "max(var(--space-4), env(safe-area-inset-bottom))",
          boxShadow: "var(--shadow-lift)",
          boxSizing: "border-box",
        }}
      >
        <div style={{ ...eyebrow, marginBottom: "2px" }}>
          {new Date(date).toLocaleDateString()} · SET {set.setNumber} · {set.reps} REPS
        </div>
        <h2
          id={titleId}
          style={{ fontFamily: "var(--font-display)", fontSize: "var(--text-h3-size)", fontWeight: 700, color: "var(--color-text-primary)", margin: "0 0 var(--space-3)" }}
        >
          {exerciseName}
        </h2>

        {flag && (
          <Notice tone="info" label="FLAGGED" style={{ marginBottom: "var(--space-3)" }}>
            {explainFlag(flag.load, flag.baseline, flag.reps, flag.kind)}
          </Notice>
        )}

        <Input
          label={label}
          value={weightText}
          onChange={(e) => setWeightText(e.target.value)}
          inputMode="decimal"
          aria-label={label}
          disabled={busy}
          autoFocus
          style={{ minHeight: "48px", fontSize: "16px" }}
          wrapperStyle={{ marginBottom: "var(--space-2)" }}
        />

        {flag?.suggestion && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setWeightText(String(flag.suggestion!.load))}
            disabled={busy}
            style={{ marginBottom: "var(--space-3)" }}
          >
            Use {flag.suggestion.load} kg
          </Button>
        )}

        {batchCandidates.length > 0 && (
          <label
            style={{
              display: "flex",
              alignItems: "center",
              gap: "var(--space-2)",
              marginBottom: "var(--space-3)",
              fontSize: "var(--text-body-sm-size)",
              color: "var(--color-text-secondary)",
              minHeight: "48px",
              cursor: busy ? "default" : "pointer",
            }}
          >
            <input
              type="checkbox"
              checked={alsoChangeOthers}
              onChange={(e) => setAlsoChangeOthers(e.target.checked)}
              disabled={busy}
              style={{ width: "20px", height: "20px", flexShrink: 0 }}
            />
            Also change the {batchCandidates.length} other set{batchCandidates.length === 1 ? "" : "s"} logged at {set.load} kg
          </label>
        )}

        {preview && <p style={{ ...muted, marginBottom: "var(--space-3)" }}>{preview}</p>}

        {error && (
          <Notice tone="danger" style={{ marginBottom: "var(--space-3)" }}>
            {error}
          </Notice>
        )}

        <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
          <Button variant="primary" fullWidth onClick={handleSave} disabled={busy || newWeight === null || !changed}>
            {saving === "save" ? "Saving…" : "Save"}
          </Button>
          {flag && (
            <Button variant="outline" fullWidth onClick={handleConfirm} disabled={busy}>
              {saving === "confirm" ? "Saving…" : "This weight is right"}
            </Button>
          )}
          {set.originalLoad !== null && (
            <Button variant="outline" fullWidth onClick={handleRestore} disabled={busy}>
              {saving === "restore" ? "Restoring…" : "Restore original"}
            </Button>
          )}
          <Button variant="ghost" fullWidth onClick={onClose} disabled={busy}>
            Cancel
          </Button>
        </div>
      </div>
    </div>
  );
}

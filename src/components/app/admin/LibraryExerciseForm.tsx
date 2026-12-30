"use client";

import { useMemo, useState } from "react";
import { Button, Input, Select, Tag, Textarea } from "@/components/ds";
import Notice from "@/components/app/Notice";
import { labelStyle } from "@/components/ds/Input";
import { qualifyingTypesFor, trainingTypeLabel, type TrainingTypeId } from "@/lib/programs/training-types";

// docs/admin-ui.md: "core" replaced as a category — training-types.ts has no
// rule for it, so an exercise filed under it never counted toward any type
// at all. Step 1's query confirmed zero *active* exercises use it (only 13
// archived ones, which open read-only and can't be re-saved anyway) — "core"
// stays available as a muscle group, which is what it actually described.
const CATEGORIES = ["resistance", "cardio", "plyometric", "mobility", "conditioning", "olympic"];
const MUSCLES = ["chest", "back", "shoulders", "biceps", "triceps", "forearms", "quads", "hamstrings", "glutes", "calves", "core", "adductors", "neck", "full_body"];
const EQUIPMENT = ["barbell", "dumbbell", "machine", "cable", "smith", "kettlebell", "bands", "bodyweight", "ezbar", "plate", "trapbar"];

export type LibraryExercise = {
  id: string;
  name: string;
  category: string;
  muscleGroup: string;
  equipment: string | null;
  instructions: string;
  videoUrl: string | null;
  isActive: boolean;
  isArchived: boolean;
  status: "available" | "inactive" | "archived";
  types: TrainingTypeId[];
  disciplines: string[];
  source: string | null;
  previousName: string | null;
  cues: string[] | null;
  commonMistake: string | null;
  hasArtwork: boolean;
};

export type LibraryExerciseFormProps = {
  mode: "create" | "edit";
  /** Required in edit mode. */
  exercise?: LibraryExercise;
  /** Create mode only — prefills the name from the "Suggested additions" link. */
  initialName?: string;
  /** For the duplicate-name check on create — every exercise's name and
   *  status, so the hint can say which one it clashes with before the admin
   *  even submits (docs/admin-ui.md: "say which it matches"). The server
   *  enforces this regardless; this is just faster feedback. */
  existingNames?: Array<{ name: string; status: LibraryExercise["status"] }>;
  onSaved: (exercise: LibraryExercise) => void;
};

function fieldsFrom(exercise?: LibraryExercise, initialName?: string) {
  return {
    name: exercise?.name ?? initialName ?? "",
    category: exercise?.category ?? "",
    muscleGroup: exercise?.muscleGroup ?? "",
    equipment: exercise?.equipment ?? "",
    yoga: exercise?.disciplines.includes("yoga") ?? false,
    pilates: exercise?.disciplines.includes("pilates") ?? false,
    instructions: exercise?.instructions ?? "",
    cuesText: (exercise?.cues ?? []).join("\n"),
    commonMistake: exercise?.commonMistake ?? "",
  };
}

/**
 * One shared form for adding and editing a library exercise
 * (docs/admin-ui.md). Edit is read-only when the exercise is archived, and
 * never offers to change its name — past workouts keep their own copy, and
 * history/personal bests group by it, so renaming only the library would
 * split them.
 */
export default function LibraryExerciseForm({ mode, exercise, initialName, existingNames = [], onSaved }: LibraryExerciseFormProps) {
  const [fields, setFields] = useState(() => fieldsFrom(exercise, initialName));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const readOnly = mode === "edit" && exercise?.status === "archived";
  const hasCues = mode === "edit" && exercise?.cues !== null && exercise?.cues !== undefined;

  function set<K extends keyof typeof fields>(key: K, value: (typeof fields)[K]) {
    setFields((f) => ({ ...f, [key]: value }));
  }

  const disciplines = useMemo(() => {
    const d: string[] = [];
    if (fields.yoga) d.push("yoga");
    if (fields.pilates) d.push("pilates");
    return d;
  }, [fields.yoga, fields.pilates]);

  // Live preview, recalculated on every change — the one rule from
  // training-types.ts, never reimplemented here.
  const qualifyingTypes = useMemo(
    () => qualifyingTypesFor({ category: fields.category, equipment: fields.equipment || null, disciplines }),
    [fields.category, fields.equipment, disciplines],
  );

  const trimmedName = fields.name.trim();
  const nameClash = mode === "create" && trimmedName
    ? existingNames.find((e) => e.name === trimmedName)
    : undefined;

  const canSave =
    !readOnly && !saving && trimmedName && fields.category && fields.muscleGroup &&
    (hasCues || fields.instructions.trim()) && !nameClash;

  async function submit() {
    if (!canSave) return;
    setSaving(true);
    setError(null);

    const cues = fields.cuesText.split("\n").map((c) => c.trim()).filter(Boolean);
    const body =
      mode === "create"
        ? {
            name: trimmedName,
            category: fields.category,
            muscleGroup: fields.muscleGroup,
            instructions: fields.instructions.trim(),
            equipment: fields.equipment || null,
            disciplines,
          }
        : {
            id: exercise!.id,
            category: fields.category,
            muscleGroup: fields.muscleGroup,
            instructions: fields.instructions.trim(),
            equipment: fields.equipment || null,
            disciplines,
            ...(hasCues ? { cues, commonMistake: fields.commonMistake.trim() } : {}),
          };

    const res = await fetch(mode === "create" ? "/api/admin/library" : "/api/admin/library", {
      method: mode === "create" ? "POST" : "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error || "Could not save this exercise. Please try again.");
      setSaving(false);
      return;
    }
    const saved = await res.json();
    setSaving(false);
    onSaved(saved);
  }

  return (
    <div style={card}>
      {readOnly && (
        <Notice tone="info" label="ARCHIVED">
          This exercise is archived and read-only. Archived exercises are never un-archived here.
        </Notice>
      )}
      {error && <Notice tone="danger">{error}</Notice>}

      {mode === "edit" ? (
        <div style={fieldGap}>
          <label style={labelStyle}>Name</label>
          <p style={{ fontSize: "16px", color: "var(--color-text-primary)", margin: "0 0 4px" }}>{exercise?.name}</p>
          <p style={{ fontSize: "var(--text-body-sm-size)", color: "var(--color-text-muted)", margin: 0 }}>
            Can&apos;t be changed here — past workouts keep their own copy of the name, and history and personal bests group by it.
          </p>
          {exercise?.previousName && (
            <p style={{ fontSize: "var(--text-body-sm-size)", color: "var(--color-text-muted)", margin: "4px 0 0" }}>
              Previously: {exercise.previousName}
            </p>
          )}
        </div>
      ) : (
        <Input
          label="Name *"
          aria-label="Name *"
          value={fields.name}
          onChange={(e) => set("name", e.target.value)}
          placeholder="e.g. Incline Cable Fly"
          required
          disabled={readOnly}
          wrapperStyle={fieldGap}
        />
      )}
      {nameClash && (
        <Notice tone="danger">
          An exercise named &quot;{trimmedName}&quot; already exists ({nameClash.status}).
        </Notice>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
        <Select label="Category *" aria-label="Category *" value={fields.category} onChange={(e) => set("category", e.target.value)} required disabled={readOnly} wrapperStyle={fieldGap}>
          <option value="" disabled>Select…</option>
          {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </Select>
        <Select label="Muscle group *" aria-label="Muscle group *" value={fields.muscleGroup} onChange={(e) => set("muscleGroup", e.target.value)} required disabled={readOnly} wrapperStyle={fieldGap}>
          <option value="" disabled>Select…</option>
          {MUSCLES.map((m) => <option key={m} value={m}>{m}</option>)}
        </Select>
      </div>
      <Select label="Equipment (optional)" aria-label="Equipment (optional)" value={fields.equipment} onChange={(e) => set("equipment", e.target.value)} disabled={readOnly} wrapperStyle={fieldGap}>
        <option value="">—</option>
        {EQUIPMENT.map((eq) => <option key={eq} value={eq}>{eq}</option>)}
      </Select>

      <div style={fieldGap}>
        <label style={labelStyle}>Exercise types (optional)</label>
        <div style={{ display: "flex", gap: "var(--space-4)" }}>
          <label style={checkboxLabel}>
            <input type="checkbox" checked={fields.yoga} onChange={(e) => set("yoga", e.target.checked)} disabled={readOnly} style={checkbox} />
            Yoga
          </label>
          <label style={checkboxLabel}>
            <input type="checkbox" checked={fields.pilates} onChange={(e) => set("pilates", e.target.checked)} disabled={readOnly} style={checkbox} />
            Pilates
          </label>
        </div>
      </div>

      {/* Live preview — recalculated as the form is filled in. */}
      <div style={fieldGap}>
        <label style={labelStyle}>Counts towards</label>
        {qualifyingTypes.length > 0 ? (
          <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
            {qualifyingTypes.map((t) => <Tag key={t} tone="ochre" size="sm">{trainingTypeLabel(t)}</Tag>)}
          </div>
        ) : (
          <p style={{ fontSize: "var(--text-body-sm-size)", color: "var(--color-text-muted)", margin: 0 }}>
            Not used in generated programs — no training type recognises this category/equipment/tag combination yet.
          </p>
        )}
      </div>

      {hasCues ? (
        <>
          <p style={{ fontSize: "var(--text-body-sm-size)", color: "var(--color-text-secondary)", margin: "0 0 var(--space-2)" }}>
            This exercise has coaching cues — athletes see these, not the instructions below, so edit the cues to change what they see.
          </p>
          <Textarea
            label="Cues (one per line)"
            aria-label="Cues (one per line)"
            value={fields.cuesText}
            onChange={(e) => set("cuesText", e.target.value)}
            rows={4}
            disabled={readOnly}
            wrapperStyle={fieldGap}
          />
          <Input
            label="Common mistake"
            aria-label="Common mistake"
            value={fields.commonMistake}
            onChange={(e) => set("commonMistake", e.target.value)}
            disabled={readOnly}
            wrapperStyle={fieldGap}
          />
          <Textarea
            label="Instructions (reference only — not shown to athletes while cues exist)"
            aria-label="Instructions (reference only — not shown to athletes while cues exist)"
            value={fields.instructions}
            readOnly
            rows={3}
            disabled
            wrapperStyle={fieldGap}
          />
        </>
      ) : (
        <Textarea
          label="Instructions / key points *"
          aria-label="Instructions / key points *"
          value={fields.instructions}
          onChange={(e) => set("instructions", e.target.value)}
          required
          rows={5}
          placeholder="How to perform it — the key coaching points."
          disabled={readOnly}
          wrapperStyle={fieldGap}
        />
      )}

      {!readOnly && (
        <Button type="button" variant="primary" disabled={!canSave} fullWidth onClick={submit} style={{ marginTop: "6px" }}>
          {saving ? "Saving…" : mode === "create" ? "Add to library" : "Save changes"}
        </Button>
      )}
    </div>
  );
}

const card: React.CSSProperties = { background: "var(--color-bg-page)", border: "var(--border-hairline)", borderRadius: "var(--radius-lg)", boxShadow: "var(--shadow-card)", padding: "var(--pad-tile)" };
const fieldGap: React.CSSProperties = { marginBottom: "var(--space-3)" };
// minHeight, not padding — a 48px touch target regardless of font metrics.
const checkboxLabel: React.CSSProperties = { display: "flex", alignItems: "center", gap: "8px", minHeight: "48px", fontSize: "var(--text-label-size)", color: "var(--color-text-primary)", cursor: "pointer" };
const checkbox: React.CSSProperties = { width: "20px", height: "20px", cursor: "pointer" };

"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Button, Input, Select, Textarea, Link } from "@/components/ds";
import Notice from "@/components/app/Notice";

const CATEGORIES = ["resistance", "cardio", "plyometric", "mobility", "conditioning", "olympic", "core"];
const MUSCLES = ["chest", "back", "shoulders", "biceps", "triceps", "forearms", "quads", "hamstrings", "glutes", "calves", "core", "adductors", "neck", "full_body"];
const EQUIPMENT = ["barbell", "dumbbell", "machine", "cable", "smith", "kettlebell", "bands", "bodyweight", "ezbar", "plate", "trapbar"];

function NewExerciseForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [name, setName] = useState(params.get("name") ?? "");
  const [category, setCategory] = useState("");
  const [muscleGroup, setMuscleGroup] = useState("");
  const [equipment, setEquipment] = useState("");
  const [instructions, setInstructions] = useState("");
  const [videoUrl, setVideoUrl] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canSave = name.trim() && category && muscleGroup && instructions.trim();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSave) { setError("Name, category, muscle group and instructions are required."); return; }
    setSaving(true); setError(null);
    const res = await fetch("/api/admin/library", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: name.trim(),
        category,
        muscleGroup,
        instructions: instructions.trim(),
        equipment: equipment || null,
        videoUrl: videoUrl.trim() || null,
      }),
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setError(d.error || "Failed to add exercise");
      setSaving(false);
      return;
    }
    router.push("/admin/library");
  }

  return (
    <div style={{ minHeight: "100vh", background: "var(--color-bg-canvas)", fontFamily: "var(--font-body)" }}>
      <div style={{ maxWidth: "620px", margin: "0 auto", padding: "var(--space-6) var(--space-4) var(--space-10)" }}>
        <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", marginBottom: "var(--gap-section)", gap: "var(--space-3)" }}>
          <h1 style={{ fontFamily: "var(--font-display)", fontSize: "var(--text-h1-size)", fontWeight: "var(--text-h1-weight)", lineHeight: "var(--text-h1-line)", color: "var(--color-text-primary)" }}>New exercise</h1>
          <Link href="/admin/library" style={{ fontSize: "var(--text-label-size)" }}>Library</Link>
        </div>

        {error && <Notice tone="danger">{error}</Notice>}

        <form onSubmit={submit} style={card}>
          <Input
            label="Name *"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Incline Cable Fly"
            required
            wrapperStyle={fieldGap}
          />
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
            <Select label="Category *" value={category} onChange={(e) => setCategory(e.target.value)} required wrapperStyle={fieldGap}>
              <option value="" disabled>Select…</option>
              {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </Select>
            <Select label="Muscle group *" value={muscleGroup} onChange={(e) => setMuscleGroup(e.target.value)} required wrapperStyle={fieldGap}>
              <option value="" disabled>Select…</option>
              {MUSCLES.map((m) => <option key={m} value={m}>{m}</option>)}
            </Select>
          </div>
          <Select label="Equipment (optional)" value={equipment} onChange={(e) => setEquipment(e.target.value)} wrapperStyle={fieldGap}>
            <option value="">—</option>
            {EQUIPMENT.map((eq) => <option key={eq} value={eq}>{eq}</option>)}
          </Select>
          <Textarea
            label="Instructions / key points *"
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            required
            rows={5}
            placeholder="How to perform it — the key coaching points."
            wrapperStyle={fieldGap}
          />
          <Input
            label="Instruction video URL (optional)"
            value={videoUrl}
            onChange={(e) => setVideoUrl(e.target.value)}
            placeholder="https://…"
            wrapperStyle={fieldGap}
          />
          <Button type="submit" variant="primary" disabled={saving || !canSave} fullWidth style={{ marginTop: "6px" }}>
            {saving ? "Adding…" : "Add to library"}
          </Button>
        </form>
      </div>
    </div>
  );
}

export default function NewExercisePage() {
  return <Suspense><NewExerciseForm /></Suspense>;
}

const card: React.CSSProperties = { background: "var(--color-bg-page)", border: "var(--border-hairline)", borderRadius: "var(--radius-lg)", boxShadow: "var(--shadow-card)", padding: "var(--pad-tile)" };
const fieldGap: React.CSSProperties = { marginBottom: "var(--space-3)" };

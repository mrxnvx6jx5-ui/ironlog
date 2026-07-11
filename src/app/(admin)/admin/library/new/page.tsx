"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";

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
    <div style={{ minHeight: "100vh", background: "#f9fafb", fontFamily: "system-ui, sans-serif" }}>
      <div style={{ maxWidth: "620px", margin: "0 auto", padding: "40px 24px 80px" }}>
        <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", marginBottom: "20px" }}>
          <h1 style={{ fontSize: "22px", fontWeight: 600, color: "#111827" }}>New exercise</h1>
          <a href="/admin/library" style={{ fontSize: "13px", color: "#F28500" }}>← Library</a>
        </div>

        {error && <div style={errorBox}>{error}</div>}

        <form onSubmit={submit} style={card}>
          <Field label="Name *">
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Incline Cable Fly" required style={input} />
          </Field>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
            <Field label="Category *">
              <select value={category} onChange={(e) => setCategory(e.target.value)} required style={input}>
                <option value="" disabled>Select…</option>
                {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </Field>
            <Field label="Muscle group *">
              <select value={muscleGroup} onChange={(e) => setMuscleGroup(e.target.value)} required style={input}>
                <option value="" disabled>Select…</option>
                {MUSCLES.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Equipment (optional)">
            <select value={equipment} onChange={(e) => setEquipment(e.target.value)} style={input}>
              <option value="">—</option>
              {EQUIPMENT.map((eq) => <option key={eq} value={eq}>{eq}</option>)}
            </select>
          </Field>
          <Field label="Instructions / key points *">
            <textarea value={instructions} onChange={(e) => setInstructions(e.target.value)} required rows={5}
              placeholder="How to perform it — the key coaching points." style={{ ...input, resize: "vertical" }} />
          </Field>
          <Field label="Instruction video URL (optional)">
            <input value={videoUrl} onChange={(e) => setVideoUrl(e.target.value)} placeholder="https://…" style={input} />
          </Field>
          <button type="submit" disabled={saving || !canSave} style={{ ...primary, width: "100%", opacity: saving || !canSave ? 0.6 : 1, cursor: saving || !canSave ? "not-allowed" : "pointer" }}>
            {saving ? "Adding…" : "Add to library"}
          </button>
        </form>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: "16px" }}>
      <label style={{ display: "block", fontSize: "13px", fontWeight: 600, color: "#111827", marginBottom: "6px" }}>{label}</label>
      {children}
    </div>
  );
}

export default function NewExercisePage() {
  return <Suspense><NewExerciseForm /></Suspense>;
}

const card: React.CSSProperties = { background: "#fff", border: "1px solid #e5e7eb", borderRadius: "12px", padding: "22px" };
const input: React.CSSProperties = { width: "100%", padding: "10px 12px", border: "1px solid #d1d5db", borderRadius: "8px", fontSize: "14px", boxSizing: "border-box", fontFamily: "inherit", background: "#fff" };
const primary: React.CSSProperties = { padding: "12px 24px", background: "#F28500", color: "#fff", border: "none", borderRadius: "8px", fontSize: "14px", fontWeight: 600, marginTop: "6px" };
const errorBox: React.CSSProperties = { background: "rgba(220,38,38,0.08)", border: "1px solid rgba(220,38,38,0.25)", borderRadius: "6px", padding: "12px 14px", color: "#dc2626", fontSize: "13px", marginBottom: "16px" };

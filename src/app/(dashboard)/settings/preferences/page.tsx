"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  PRIMARY_GOALS,
  EXPERIENCE_LEVELS,
  EQUIPMENT_OPTIONS,
  REP_RANGE_STYLES,
  MUSCLE_GROUPS,
  TRAINING_QUALITIES,
  HOME_EQUIPMENT,
  SEXES,
  LABELS,
} from "@/lib/onboarding/schema";

type Form = {
  primaryGoal: string;
  experienceLevel: string;
  daysPerWeek: number;
  sessionLengthMin: number;
  equipment: string;
  homeEquipment: string[];
  focusMuscleGroups: string[];
  trainingQualities: string[];
  improvementFocus: string;
  preferredExercises: string;
  avoidedExercises: string;
  repRangeStyle: string;
  injuries: string;
  pastInjuries: string;
  healthConditions: string;
  constraints: string;
  sex: string;
  ageYears: string;
  bodyweightKg: string;
};

const EMPTY: Form = {
  primaryGoal: "",
  experienceLevel: "",
  daysPerWeek: 3,
  sessionLengthMin: 60,
  equipment: "",
  homeEquipment: [],
  focusMuscleGroups: [],
  trainingQualities: [],
  improvementFocus: "",
  preferredExercises: "",
  avoidedExercises: "",
  repRangeStyle: "",
  injuries: "",
  pastInjuries: "",
  healthConditions: "",
  constraints: "",
  sex: "",
  ageYears: "",
  bodyweightKg: "",
};

const TABS = ["Goals", "Schedule & equipment", "Focus", "Health & injuries"] as const;

export default function PreferencesPage() {
  const router = useRouter();
  const [form, setForm] = useState<Form>(EMPTY);
  const [tab, setTab] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    fetch("/api/onboarding")
      .then((res) => {
        if (res.status === 401) { router.push("/login"); return null; }
        return res.json();
      })
      .then((data) => {
        const p = data?.preferences;
        if (p) {
          setForm({
            primaryGoal: p.primaryGoal ?? "",
            experienceLevel: p.experienceLevel ?? "",
            daysPerWeek: p.daysPerWeek ?? 3,
            sessionLengthMin: p.sessionLengthMin ?? 60,
            equipment: p.equipment ?? "",
            homeEquipment: p.homeEquipment ?? [],
            focusMuscleGroups: p.focusMuscleGroups ?? [],
            trainingQualities: p.trainingQualities ?? [],
            improvementFocus: p.improvementFocus ?? "",
            preferredExercises: p.preferredExercises ?? "",
            avoidedExercises: p.avoidedExercises ?? "",
            repRangeStyle: p.repRangeStyle ?? "",
            injuries: p.injuries ?? "",
            pastInjuries: p.pastInjuries ?? "",
            healthConditions: p.healthConditions ?? "",
            sex: p.sex ?? "",
            constraints: p.constraints ?? "",
            ageYears: p.ageYears != null ? String(p.ageYears) : "",
            bodyweightKg: p.bodyweightKg != null ? String(p.bodyweightKg) : "",
          });
        }
        setLoading(false);
      });
  }, [router]);

  function set<K extends keyof Form>(key: K, value: Form[K]) {
    setForm((f) => ({ ...f, [key]: value }));
    setSaved(false);
  }

  function toggleMuscle(m: string) {
    setForm((f) => ({
      ...f,
      focusMuscleGroups: f.focusMuscleGroups.includes(m)
        ? f.focusMuscleGroups.filter((x) => x !== m)
        : [...f.focusMuscleGroups, m],
    }));
    setSaved(false);
  }

  function toggleQuality(q: string) {
    setForm((f) => ({
      ...f,
      trainingQualities: f.trainingQualities.includes(q)
        ? f.trainingQualities.filter((x) => x !== q)
        : [...f.trainingQualities, q],
    }));
    setSaved(false);
  }

  function toggleHomeEquipment(e: string) {
    setForm((f) => ({
      ...f,
      homeEquipment: f.homeEquipment.includes(e)
        ? f.homeEquipment.filter((x) => x !== e)
        : [...f.homeEquipment, e],
    }));
    setSaved(false);
  }

  const canSave =
    !!form.primaryGoal &&
    !!form.experienceLevel &&
    !!form.equipment &&
    form.daysPerWeek >= 1 &&
    form.sessionLengthMin >= 15;

  async function handleSave() {
    setSaving(true);
    setError(null);
    setSaved(false);
    const payload = {
      primaryGoal: form.primaryGoal,
      experienceLevel: form.experienceLevel,
      daysPerWeek: form.daysPerWeek,
      sessionLengthMin: form.sessionLengthMin,
      equipment: form.equipment,
      homeEquipment: form.equipment === "home" ? form.homeEquipment : [],
      focusMuscleGroups: form.focusMuscleGroups,
      trainingQualities: form.trainingQualities,
      improvementFocus: form.improvementFocus.trim() || null,
      preferredExercises: form.preferredExercises.trim() || null,
      avoidedExercises: form.avoidedExercises.trim() || null,
      repRangeStyle: form.repRangeStyle || null,
      injuries: form.injuries.trim() || null,
      pastInjuries: form.pastInjuries.trim() || null,
      healthConditions: form.healthConditions.trim() || null,
      constraints: form.constraints.trim() || null,
      sex: form.sex || null,
      ageYears: form.ageYears ? Number(form.ageYears) : null,
      bodyweightKg: form.bodyweightKg ? Number(form.bodyweightKg) : null,
    };

    const res = await fetch("/api/onboarding", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error || "Could not save your preferences. Please try again.");
      setSaving(false);
      return;
    }
    setSaving(false);
    setSaved(true);
  }

  return (
    <div style={{ minHeight: "100vh", background: "#f9fafb", fontFamily: "system-ui, sans-serif" }}>
      <div style={{ background: "#fff", borderBottom: "1px solid #e5e7eb", padding: "16px 20px", display: "flex", alignItems: "center", gap: "12px" }}>
        <button onClick={() => router.push("/programs")} style={ghost}>← Back</button>
        <h1 style={{ color: "#111827", fontSize: "16px", fontWeight: 600 }}>Training preferences</h1>
      </div>

      <div style={{ maxWidth: "620px", margin: "0 auto", padding: "24px 20px 96px" }}>
        <p style={{ color: "#6b7280", fontSize: "13px", marginBottom: "20px" }}>
          The AI coach uses these to generate your programs. Update them any time.
        </p>

        {/* Tabs */}
        <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginBottom: "20px" }}>
          {TABS.map((t, i) => (
            <button key={t} onClick={() => setTab(i)} style={tabStyle(i === tab)}>{t}</button>
          ))}
        </div>

        {error && <div style={errorBox}>{error}</div>}
        {saved && <div style={successBox}>Preferences saved.</div>}

        {loading ? (
          <p style={{ color: "#9ca3af", fontSize: "14px" }}>Loading…</p>
        ) : (
          <div style={card}>
            {tab === 0 && (
              <>
                <Field label="Primary goal">
                  <Choices options={[...PRIMARY_GOALS]} value={form.primaryGoal} onPick={(v) => set("primaryGoal", v)} />
                </Field>
                <Field label="Experience level">
                  <Choices options={[...EXPERIENCE_LEVELS]} value={form.experienceLevel} onPick={(v) => set("experienceLevel", v)} />
                </Field>
                <Field label="Qualities to develop (optional)">
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                    {TRAINING_QUALITIES.map((q) => (
                      <button key={q} type="button" onClick={() => toggleQuality(q)} style={chip(form.trainingQualities.includes(q))}>
                        {LABELS[q]}
                      </button>
                    ))}
                  </div>
                </Field>
                <Field label="Anything specific you want to improve? (optional)">
                  <textarea value={form.improvementFocus} onChange={(e) => set("improvementFocus", e.target.value)}
                    placeholder="e.g. touch my toes, run 5k without stopping, stronger overhead press" style={textarea} />
                </Field>
              </>
            )}

            {tab === 1 && (
              <>
                <Field label={`Days per week you can train: ${form.daysPerWeek}`}>
                  <input type="range" min={1} max={7} value={form.daysPerWeek}
                    onChange={(e) => set("daysPerWeek", Number(e.target.value))} style={{ width: "100%" }} />
                </Field>
                <Field label={`Typical session length: ${form.sessionLengthMin} min`}>
                  <input type="range" min={15} max={120} step={15} value={form.sessionLengthMin}
                    onChange={(e) => set("sessionLengthMin", Number(e.target.value))} style={{ width: "100%" }} />
                </Field>
                <Field label="Equipment available">
                  <Choices options={[...EQUIPMENT_OPTIONS]} value={form.equipment} onPick={(v) => set("equipment", v)} />
                </Field>
                {form.equipment === "home" && (
                  <Field label="What's in your home gym? (select all that apply)">
                    <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                      {HOME_EQUIPMENT.map((e) => (
                        <button key={e} type="button" onClick={() => toggleHomeEquipment(e)} style={chip(form.homeEquipment.includes(e))}>
                          {LABELS[e]}
                        </button>
                      ))}
                    </div>
                  </Field>
                )}
              </>
            )}

            {tab === 2 && (
              <>
                <Field label="Muscle groups to emphasise (optional)">
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                    {MUSCLE_GROUPS.map((m) => (
                      <button key={m} type="button" onClick={() => toggleMuscle(m)} style={chip(form.focusMuscleGroups.includes(m))}>
                        {LABELS[m]}
                      </button>
                    ))}
                  </div>
                </Field>
                <Field label="Preferred rep range (optional)">
                  <Choices options={[...REP_RANGE_STYLES]} value={form.repRangeStyle} onPick={(v) => set("repRangeStyle", v === form.repRangeStyle ? "" : v)} />
                </Field>
                <Field label="Exercises you love (optional)">
                  <textarea value={form.preferredExercises} onChange={(e) => set("preferredExercises", e.target.value)}
                    placeholder="e.g. back squat, pull-ups" style={textarea} />
                </Field>
                <Field label="Exercises to avoid (optional)">
                  <textarea value={form.avoidedExercises} onChange={(e) => set("avoidedExercises", e.target.value)}
                    placeholder="e.g. barbell overhead press" style={textarea} />
                </Field>
              </>
            )}

            {tab === 3 && (
              <>
                <Field label="Current injuries or movements to avoid (optional)">
                  <textarea value={form.injuries} onChange={(e) => set("injuries", e.target.value)}
                    placeholder="e.g. left shoulder impingement — no heavy pressing" style={textarea} />
                </Field>
                <Field label="Past injuries or surgeries (optional)">
                  <textarea value={form.pastInjuries} onChange={(e) => set("pastInjuries", e.target.value)}
                    placeholder="e.g. ACL reconstruction 2021, healed" style={textarea} />
                </Field>
                <Field label="Health conditions (optional)">
                  <textarea value={form.healthConditions} onChange={(e) => set("healthConditions", e.target.value)}
                    placeholder="e.g. asthma, high blood pressure" style={textarea} />
                </Field>
                <Field label="Other constraints (optional)">
                  <textarea value={form.constraints} onChange={(e) => set("constraints", e.target.value)}
                    placeholder="e.g. travel often, prefer dumbbell-only on weeks away" style={textarea} />
                </Field>
                <Field label="Sex (optional — used for energy estimates)">
                  <Choices options={[...SEXES]} value={form.sex} onPick={(v) => set("sex", v === form.sex ? "" : v)} />
                </Field>
                <div style={{ display: "flex", gap: "12px" }}>
                  <Field label="Age (optional)">
                    <input type="number" value={form.ageYears} onChange={(e) => set("ageYears", e.target.value)} placeholder="years" style={input} />
                  </Field>
                  <Field label="Bodyweight (optional)">
                    <input type="number" value={form.bodyweightKg} onChange={(e) => set("bodyweightKg", e.target.value)} placeholder="kg" style={input} />
                  </Field>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* Sticky save bar */}
      {!loading && (
        <div style={{ position: "fixed", bottom: 0, left: 0, right: 0, background: "#fff", borderTop: "1px solid #e5e7eb", padding: "12px 20px" }}>
          <div style={{ maxWidth: "620px", margin: "0 auto", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px" }}>
            <span style={{ color: "#9ca3af", fontSize: "12px" }}>
              {canSave ? "" : "Goal, experience and equipment are required."}
            </span>
            <button onClick={handleSave} disabled={saving || !canSave} style={primaryButton(saving || !canSave)}>
              {saving ? "Saving…" : "Save changes"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: "20px", flex: 1 }}>
      <label style={{ display: "block", fontSize: "13px", fontWeight: 600, color: "#111827", marginBottom: "10px" }}>{label}</label>
      {children}
    </div>
  );
}

function Choices({ options, value, onPick }: { options: string[]; value: string; onPick: (v: string) => void }) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
      {options.map((o) => (
        <button key={o} type="button" onClick={() => onPick(o)} style={chip(value === o)}>
          {LABELS[o] ?? o}
        </button>
      ))}
    </div>
  );
}

const card: React.CSSProperties = { background: "#fff", border: "1px solid #e5e7eb", borderRadius: "12px", padding: "24px" };
const ghost: React.CSSProperties = { background: "transparent", border: "1px solid #e5e7eb", borderRadius: "6px", color: "#6b7280", fontSize: "12px", padding: "6px 12px", cursor: "pointer" };

const errorBox: React.CSSProperties = {
  background: "rgba(220,38,38,0.08)", border: "1px solid rgba(220,38,38,0.25)", borderRadius: "6px",
  padding: "12px 14px", color: "#dc2626", fontSize: "13px", marginBottom: "16px",
};
const successBox: React.CSSProperties = {
  background: "rgba(22,163,74,0.08)", border: "1px solid rgba(22,163,74,0.25)", borderRadius: "6px",
  padding: "12px 14px", color: "#16a34a", fontSize: "13px", marginBottom: "16px",
};

const input: React.CSSProperties = {
  width: "100%", padding: "12px 14px", border: "1px solid #d1d5db", borderRadius: "8px",
  fontSize: "14px", boxSizing: "border-box", fontFamily: "inherit",
};
const textarea: React.CSSProperties = { ...input, minHeight: "70px", resize: "vertical" };

function tabStyle(active: boolean): React.CSSProperties {
  return {
    padding: "8px 14px", borderRadius: "999px",
    border: `1px solid ${active ? "#F28500" : "#d1d5db"}`,
    background: active ? "#F28500" : "#fff", color: active ? "#fff" : "#374151",
    fontSize: "13px", fontWeight: 500, cursor: "pointer",
  };
}

function chip(active: boolean): React.CSSProperties {
  return {
    padding: "10px 14px", borderRadius: "999px",
    border: `1px solid ${active ? "#F28500" : "#d1d5db"}`,
    background: active ? "#F28500" : "#fff", color: active ? "#fff" : "#374151",
    fontSize: "13px", fontWeight: 500, cursor: "pointer",
  };
}

function primaryButton(disabled: boolean): React.CSSProperties {
  return {
    padding: "12px 24px", background: "#F28500", color: "#fff", border: "none",
    borderRadius: "8px", fontSize: "14px", fontWeight: 600,
    cursor: disabled ? "not-allowed" : "pointer", opacity: disabled ? 0.6 : 1,
  };
}

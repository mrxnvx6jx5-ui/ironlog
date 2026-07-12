"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  PRIMARY_GOALS,
  EXPERIENCE_LEVELS,
  EQUIPMENT_OPTIONS,
  REP_RANGE_STYLES,
  MUSCLE_GROUPS,
  TRAINING_QUALITIES,
  HOME_EQUIPMENT,
  SEXES,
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

const LABELS: Record<string, string> = {
  strength: "Strength",
  hypertrophy: "Muscle / hypertrophy",
  fat_loss: "Fat loss",
  general: "General fitness",
  beginner: "Beginner",
  intermediate: "Intermediate",
  advanced: "Advanced",
  full_gym: "Full gym",
  home: "Home gym",
  minimal: "Minimal / bodyweight",
  low: "Low (1–5)",
  moderate: "Moderate (6–12)",
  high: "High (12+)",
  mixed: "Mixed",
  chest: "Chest",
  back: "Back",
  shoulders: "Shoulders",
  arms: "Arms",
  legs: "Legs",
  glutes: "Glutes",
  core: "Core",
  mobility: "Mobility",
  flexibility: "Flexibility",
  endurance: "Endurance",
  power: "Power / explosiveness",
  balance: "Balance / stability",
  conditioning: "Conditioning",
};

const STEPS = ["Goals", "Schedule", "Focus", "Constraints", "Review"];

export default function OnboardingPage() {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState<Form>({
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
  });

  function set<K extends keyof Form>(key: K, value: Form[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  function toggleMuscle(m: string) {
    setForm((f) => ({
      ...f,
      focusMuscleGroups: f.focusMuscleGroups.includes(m)
        ? f.focusMuscleGroups.filter((x) => x !== m)
        : [...f.focusMuscleGroups, m],
    }));
  }

  function toggleQuality(q: string) {
    setForm((f) => ({
      ...f,
      trainingQualities: f.trainingQualities.includes(q)
        ? f.trainingQualities.filter((x) => x !== q)
        : [...f.trainingQualities, q],
    }));
  }

  function toggleHomeEquipment(e: string) {
    setForm((f) => ({
      ...f,
      homeEquipment: f.homeEquipment.includes(e)
        ? f.homeEquipment.filter((x) => x !== e)
        : [...f.homeEquipment, e],
    }));
  }

  function canAdvance(): boolean {
    if (step === 0) return !!form.primaryGoal && !!form.experienceLevel;
    if (step === 1) return form.daysPerWeek >= 1 && form.sessionLengthMin >= 15 && !!form.equipment;
    return true;
  }

  async function handleSubmit() {
    setSaving(true);
    setError(null);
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

    router.push("/today");
  }

  return (
    <div style={{ minHeight: "100vh", background: "#f9fafb", fontFamily: "system-ui, sans-serif" }}>
      <div style={{ maxWidth: "560px", margin: "0 auto", padding: "40px 24px 80px" }}>
        <h1 style={{ fontSize: "24px", fontWeight: 600, color: "#F28500", marginBottom: "4px" }}>
          Let&apos;s build your training profile
        </h1>
        <p style={{ color: "#6b7280", fontSize: "14px", marginBottom: "24px" }}>
          This personalises the programs the AI coach generates for you.
        </p>

        {/* Progress */}
        <div style={{ display: "flex", gap: "6px", marginBottom: "28px" }}>
          {STEPS.map((s, i) => (
            <div key={s} style={{ flex: 1 }}>
              <div style={{
                height: "4px",
                borderRadius: "2px",
                background: i <= step ? "#F28500" : "#e5e7eb",
              }} />
              <div style={{ fontSize: "11px", color: i === step ? "#111827" : "#9ca3af", marginTop: "6px", textAlign: "center" }}>
                {s}
              </div>
            </div>
          ))}
        </div>

        {error && (
          <div style={errorBox}>{error}</div>
        )}

        <div style={card}>
          {step === 0 && (
            <>
              <Field label="What's your primary goal?">
                <Choices options={[...PRIMARY_GOALS]} value={form.primaryGoal} onPick={(v) => set("primaryGoal", v)} />
              </Field>
              <Field label="How would you describe your experience?">
                <Choices options={[...EXPERIENCE_LEVELS]} value={form.experienceLevel} onPick={(v) => set("experienceLevel", v)} />
              </Field>
              <Field label="Qualities to develop (optional)">
                <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                  {TRAINING_QUALITIES.map((q) => (
                    <button key={q} type="button" onClick={() => toggleQuality(q)}
                      style={chip(form.trainingQualities.includes(q))}>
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

          {step === 1 && (
            <>
              <Field label={`Days per week you can train: ${form.daysPerWeek}`}>
                <input type="range" min={1} max={7} value={form.daysPerWeek}
                  onChange={(e) => set("daysPerWeek", Number(e.target.value))} style={{ width: "100%" }} />
              </Field>
              <Field label={`Typical session length: ${form.sessionLengthMin} min`}>
                <input type="range" min={15} max={120} step={15} value={form.sessionLengthMin}
                  onChange={(e) => set("sessionLengthMin", Number(e.target.value))} style={{ width: "100%" }} />
              </Field>
              <Field label="What equipment do you have?">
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

          {step === 2 && (
            <>
              <Field label="Muscle groups to emphasise (optional)">
                <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                  {MUSCLE_GROUPS.map((m) => (
                    <button key={m} type="button" onClick={() => toggleMuscle(m)}
                      style={chip(form.focusMuscleGroups.includes(m))}>
                      {LABELS[m]}
                    </button>
                  ))}
                </div>
              </Field>
              <Field label="Preferred rep range (optional)">
                <Choices options={[...REP_RANGE_STYLES]} value={form.repRangeStyle} onPick={(v) => set("repRangeStyle", v)} />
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

          {step === 3 && (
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
                  <input type="number" value={form.ageYears} onChange={(e) => set("ageYears", e.target.value)}
                    placeholder="years" style={input} />
                </Field>
                <Field label="Bodyweight (optional)">
                  <input type="number" value={form.bodyweightKg} onChange={(e) => set("bodyweightKg", e.target.value)}
                    placeholder="kg" style={input} />
                </Field>
              </div>
            </>
          )}

          {step === 4 && (
            <div style={{ fontSize: "14px", color: "#374151", lineHeight: 1.8 }}>
              <Review label="Goal" value={LABELS[form.primaryGoal]} />
              <Review label="Experience" value={LABELS[form.experienceLevel]} />
              <Review label="Days / week" value={String(form.daysPerWeek)} />
              <Review label="Session length" value={`${form.sessionLengthMin} min`} />
              <Review label="Equipment" value={LABELS[form.equipment]} />
              {form.equipment === "home" && (
                <Review label="Home equipment" value={form.homeEquipment.map((e) => LABELS[e]).join(", ") || "—"} />
              )}
              <Review label="Focus" value={form.focusMuscleGroups.map((m) => LABELS[m]).join(", ") || "—"} />
              <Review label="Qualities" value={form.trainingQualities.map((q) => LABELS[q]).join(", ") || "—"} />
              <Review label="Improve" value={form.improvementFocus || "—"} />
              <Review label="Rep range" value={form.repRangeStyle ? LABELS[form.repRangeStyle] : "—"} />
              <Review label="Loves" value={form.preferredExercises || "—"} />
              <Review label="Avoids" value={form.avoidedExercises || "—"} />
              <Review label="Current injuries" value={form.injuries || "—"} />
              <Review label="Past injuries" value={form.pastInjuries || "—"} />
              <Review label="Health conditions" value={form.healthConditions || "—"} />
              <Review label="Constraints" value={form.constraints || "—"} />
              <Review label="Sex" value={form.sex ? LABELS[form.sex] : "—"} />
            </div>
          )}
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", marginTop: "24px" }}>
          <button type="button" disabled={step === 0 || saving}
            onClick={() => setStep((s) => Math.max(0, s - 1))} style={ghostButton(step === 0 || saving)}>
            Back
          </button>
          {step < STEPS.length - 1 ? (
            <button type="button" disabled={!canAdvance()}
              onClick={() => setStep((s) => s + 1)} style={primaryButton(!canAdvance())}>
              Continue
            </button>
          ) : (
            <button type="button" disabled={saving} onClick={handleSubmit} style={primaryButton(saving)}>
              {saving ? "Saving…" : "Finish & generate"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: "20px", flex: 1 }}>
      <label style={{ display: "block", fontSize: "13px", fontWeight: 600, color: "#111827", marginBottom: "10px" }}>
        {label}
      </label>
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

function Review({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid #f3f4f6", padding: "6px 0" }}>
      <span style={{ color: "#6b7280" }}>{label}</span>
      <span style={{ fontWeight: 500, textAlign: "right", maxWidth: "60%" }}>{value}</span>
    </div>
  );
}

const card: React.CSSProperties = {
  background: "#fff",
  border: "1px solid #e5e7eb",
  borderRadius: "12px",
  padding: "24px",
};

const errorBox: React.CSSProperties = {
  background: "rgba(220,38,38,0.08)",
  border: "1px solid rgba(220,38,38,0.25)",
  borderRadius: "6px",
  padding: "12px 14px",
  color: "#dc2626",
  fontSize: "13px",
  marginBottom: "16px",
};

const input: React.CSSProperties = {
  width: "100%",
  padding: "12px 14px",
  border: "1px solid #d1d5db",
  borderRadius: "8px",
  fontSize: "14px",
  boxSizing: "border-box",
  fontFamily: "inherit",
};

const textarea: React.CSSProperties = { ...input, minHeight: "70px", resize: "vertical" };

function chip(active: boolean): React.CSSProperties {
  return {
    padding: "10px 14px",
    borderRadius: "999px",
    border: `1px solid ${active ? "#F28500" : "#d1d5db"}`,
    background: active ? "#F28500" : "#fff",
    color: active ? "#fff" : "#374151",
    fontSize: "13px",
    fontWeight: 500,
    cursor: "pointer",
  };
}

function primaryButton(disabled: boolean): React.CSSProperties {
  return {
    padding: "12px 24px",
    background: "#F28500",
    color: "#fff",
    border: "none",
    borderRadius: "8px",
    fontSize: "14px",
    fontWeight: 600,
    cursor: disabled ? "not-allowed" : "pointer",
    opacity: disabled ? 0.6 : 1,
  };
}

function ghostButton(disabled: boolean): React.CSSProperties {
  return {
    padding: "12px 24px",
    background: "transparent",
    color: "#6b7280",
    border: "1px solid #d1d5db",
    borderRadius: "8px",
    fontSize: "14px",
    fontWeight: 600,
    cursor: disabled ? "not-allowed" : "pointer",
    opacity: disabled ? 0.5 : 1,
  };
}

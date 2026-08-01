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
  LABELS,
} from "@/lib/onboarding/schema";
import { Button, Card } from "@/components/ds";
import Notice from "@/components/app/Notice";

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
    <div style={{ minHeight: "100vh", background: "var(--color-bg-canvas)", fontFamily: "var(--font-body)" }}>
      <div style={{ maxWidth: "560px", margin: "0 auto", padding: "var(--space-6) var(--space-4) var(--space-10)" }}>
        <div style={{ ...eyebrow, color: "var(--color-brand-accent)", marginBottom: "var(--space-2)" }}>SETUP</div>
        <h1 style={{ fontFamily: "var(--font-display)", fontSize: "var(--text-h1-size)", fontWeight: "var(--text-h1-weight)", lineHeight: "var(--text-h1-line)", color: "var(--color-text-primary)", marginBottom: "var(--space-1)" }}>
          Let&apos;s build your training profile
        </h1>
        <p style={{ color: "var(--color-text-secondary)", fontSize: "var(--text-body-size)", marginBottom: "var(--space-4)" }}>
          This personalises the programs the AI coach generates for you.
        </p>

        {/* Progress */}
        <div style={{ display: "flex", gap: "6px", marginBottom: "28px" }}>
          {STEPS.map((s, i) => (
            <div key={s} style={{ flex: 1 }}>
              <div style={{
                height: "4px",
                borderRadius: "2px",
                background: i <= step ? "var(--color-brand-primary)" : "var(--color-bg-sunken)",
                transition: "var(--transition-colors)",
              }} />
              <div style={{ ...eyebrow, color: i === step ? "var(--color-text-primary)" : "var(--color-text-muted)", marginTop: "6px", textAlign: "center" }}>
                {s.toUpperCase()}
              </div>
            </div>
          ))}
        </div>

        {error && <Notice tone="danger">{error}</Notice>}

        <Card padding="var(--space-4)">
          {step === 0 && (
            <>
              <Field label="What's your primary goal?">
                <Choices options={[...PRIMARY_GOALS]} value={form.primaryGoal} onPick={(v) => set("primaryGoal", v)} />
              </Field>
              <Field label="How would you describe your experience?">
                <Choices options={[...EXPERIENCE_LEVELS]} value={form.experienceLevel} onPick={(v) => set("experienceLevel", v)} />
              </Field>
              <Field label="Qualities to develop (optional)">
                <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-2)" }}>
                  {TRAINING_QUALITIES.map((q) => (
                    <button key={q} type="button" onClick={() => toggleQuality(q)} aria-pressed={form.trainingQualities.includes(q)}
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
                  onChange={(e) => set("daysPerWeek", Number(e.target.value))} style={range} />
              </Field>
              <Field label={`Typical session length: ${form.sessionLengthMin} min`}>
                <input type="range" min={15} max={120} step={15} value={form.sessionLengthMin}
                  onChange={(e) => set("sessionLengthMin", Number(e.target.value))} style={range} />
              </Field>
              <Field label="What equipment do you have?">
                <Choices options={[...EQUIPMENT_OPTIONS]} value={form.equipment} onPick={(v) => set("equipment", v)} />
              </Field>
              {form.equipment === "home" && (
                <Field label="What's in your home gym? (select all that apply)">
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-2)" }}>
                    {HOME_EQUIPMENT.map((e) => (
                      <button key={e} type="button" onClick={() => toggleHomeEquipment(e)} aria-pressed={form.homeEquipment.includes(e)} style={chip(form.homeEquipment.includes(e))}>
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
                <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-2)" }}>
                  {MUSCLE_GROUPS.map((m) => (
                    <button key={m} type="button" onClick={() => toggleMuscle(m)} aria-pressed={form.focusMuscleGroups.includes(m)}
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
            <div style={{ fontSize: "var(--text-body-sm-size)", color: "var(--color-text-secondary)", lineHeight: 1.8 }}>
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
        </Card>

        <div style={{ display: "flex", justifyContent: "space-between", marginTop: "var(--space-4)" }}>
          <Button variant="outline" disabled={step === 0 || saving}
            onClick={() => setStep((s) => Math.max(0, s - 1))}>
            Back
          </Button>
          {step < STEPS.length - 1 ? (
            <Button variant="primary" disabled={!canAdvance()}
              onClick={() => setStep((s) => s + 1)}>
              Continue
            </Button>
          ) : (
            <Button variant="primary" disabled={saving} onClick={handleSubmit}>
              {saving ? "Saving…" : "Finish & generate"}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: "var(--gap-section)", flex: 1 }}>
      <label style={{ display: "block", fontFamily: "var(--font-body)", fontSize: "var(--text-label-size)", fontWeight: 600, color: "var(--color-text-primary)", marginBottom: "var(--gap-inline)" }}>
        {label}
      </label>
      {children}
    </div>
  );
}

function Choices({ options, value, onPick }: { options: string[]; value: string; onPick: (v: string) => void }) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-2)" }}>
      {options.map((o) => (
        <button key={o} type="button" onClick={() => onPick(o)} aria-pressed={value === o} style={chip(value === o)}>
          {LABELS[o] ?? o}
        </button>
      ))}
    </div>
  );
}

function Review({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "var(--border-hairline)", padding: "6px 0", gap: "var(--space-3)" }}>
      <span style={{ color: "var(--color-text-muted)" }}>{label}</span>
      <span style={{ color: "var(--color-text-primary)", fontWeight: 500, textAlign: "right", maxWidth: "60%" }}>{value}</span>
    </div>
  );
}

/** Pill selector — solid Ochre with Ironbark text when selected, matching Tag. */
function chip(active: boolean): React.CSSProperties {
  return {
    padding: "10px 14px",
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

const eyebrow: React.CSSProperties = { fontFamily: "var(--font-mono)", fontSize: "var(--text-meta-size)", letterSpacing: "var(--text-meta-tracking)", color: "var(--color-text-muted)" };

const input: React.CSSProperties = {
  width: "100%",
  padding: "12px 14px",
  border: "var(--border-default)",
  borderRadius: "var(--radius-sm)",
  fontFamily: "var(--font-body)",
  fontSize: "15px",
  color: "var(--color-text-primary)",
  background: "var(--color-bg-page)",
  boxSizing: "border-box",
  outline: "none",
  transition: "var(--transition-colors)",
};

const textarea: React.CSSProperties = { ...input, minHeight: "70px", resize: "vertical" };
const range: React.CSSProperties = { width: "100%", accentColor: "var(--color-brand-primary)" };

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
    <div style={{ minHeight: "100vh", background: "var(--color-bg-canvas)", fontFamily: "var(--font-body)" }}>
      <div style={{ background: "var(--color-bg-page)", borderBottom: "var(--border-hairline)", padding: "var(--space-3) var(--space-4)", display: "flex", alignItems: "center", gap: "12px" }}>
        <Button variant="outline" size="sm" onClick={() => router.push("/programs")}>Back</Button>
        <h1 style={{ fontFamily: "var(--font-display)", color: "var(--color-text-primary)", fontSize: "var(--text-h3-size)", fontWeight: 700, margin: 0 }}>Training preferences</h1>
      </div>

      <div style={{ maxWidth: "620px", margin: "0 auto", padding: "var(--space-4) var(--space-4) var(--space-12)" }}>
        <p style={{ color: "var(--color-text-secondary)", fontSize: "var(--text-body-sm-size)", marginBottom: "var(--gap-section)" }}>
          The AI coach uses these to generate your programs. Update them any time.
        </p>

        {/* Tabs */}
        <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-2)", marginBottom: "var(--gap-section)" }}>
          {TABS.map((t, i) => (
            <button key={t} type="button" onClick={() => setTab(i)} aria-pressed={i === tab} style={chip(i === tab)}>{t}</button>
          ))}
        </div>

        {error && <Notice tone="danger">{error}</Notice>}
        {saved && <Notice tone="success">Preferences saved.</Notice>}

        {loading ? (
          <p style={{ color: "var(--color-text-muted)", fontSize: "var(--text-body-sm-size)" }}>Loading…</p>
        ) : (
          <Card padding="var(--space-4)">
            {tab === 0 && (
              <>
                <Field label="Primary goal">
                  <Choices options={[...PRIMARY_GOALS]} value={form.primaryGoal} onPick={(v) => set("primaryGoal", v)} />
                </Field>
                <Field label="Experience level">
                  <Choices options={[...EXPERIENCE_LEVELS]} value={form.experienceLevel} onPick={(v) => set("experienceLevel", v)} />
                </Field>
                <Field label="Qualities to develop (optional)">
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-2)" }}>
                    {TRAINING_QUALITIES.map((q) => (
                      <button key={q} type="button" onClick={() => toggleQuality(q)} aria-pressed={form.trainingQualities.includes(q)} style={chip(form.trainingQualities.includes(q))}>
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
                    onChange={(e) => set("daysPerWeek", Number(e.target.value))} style={range} />
                </Field>
                <Field label={`Typical session length: ${form.sessionLengthMin} min`}>
                  <input type="range" min={15} max={120} step={15} value={form.sessionLengthMin}
                    onChange={(e) => set("sessionLengthMin", Number(e.target.value))} style={range} />
                </Field>
                <Field label="Equipment available">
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

            {tab === 2 && (
              <>
                <Field label="Muscle groups to emphasise (optional)">
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-2)" }}>
                    {MUSCLE_GROUPS.map((m) => (
                      <button key={m} type="button" onClick={() => toggleMuscle(m)} aria-pressed={form.focusMuscleGroups.includes(m)} style={chip(form.focusMuscleGroups.includes(m))}>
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
          </Card>
        )}
      </div>

      {/* Sticky save bar */}
      {!loading && (
        <div style={{ position: "fixed", bottom: 0, left: 0, right: 0, background: "var(--color-bg-page)", borderTop: "var(--border-hairline)", padding: "12px var(--space-4)" }}>
          <div style={{ maxWidth: "620px", margin: "0 auto", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px" }}>
            <span style={{ fontFamily: "var(--font-mono)", color: "var(--color-text-muted)", fontSize: "var(--text-meta-size)", letterSpacing: "var(--text-meta-tracking)" }}>
              {canSave ? "" : "GOAL, EXPERIENCE AND EQUIPMENT ARE REQUIRED."}
            </span>
            <Button variant="primary" onClick={handleSave} disabled={saving || !canSave}>
              {saving ? "Saving…" : "Save changes"}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: "var(--gap-section)", flex: 1 }}>
      <label style={{ display: "block", fontFamily: "var(--font-body)", fontSize: "var(--text-label-size)", fontWeight: 600, color: "var(--color-text-primary)", marginBottom: "var(--gap-inline)" }}>{label}</label>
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

/** Pill selector. Selected is a solid Ochre fill with Ironbark text — the same
 *  pairing the Tag component uses for its ochre tone. */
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

const input: React.CSSProperties = {
  width: "100%", padding: "12px 14px", border: "var(--border-default)", borderRadius: "var(--radius-sm)",
  fontFamily: "var(--font-body)", fontSize: "15px", color: "var(--color-text-primary)",
  background: "var(--color-bg-page)", boxSizing: "border-box", outline: "none",
  transition: "var(--transition-colors)",
};
const textarea: React.CSSProperties = { ...input, minHeight: "70px", resize: "vertical" };
const range: React.CSSProperties = { width: "100%", accentColor: "var(--color-brand-primary)" };

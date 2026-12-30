"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { LABELS } from "@/lib/onboarding/schema";
import { Button, Card } from "@/components/ds";
import Notice from "@/components/app/Notice";
import { FIELD_GROUPS } from "@/components/app/PreferenceFields";
import { useLibrary } from "@/lib/useLibrary";
import { sectionEyebrow as eyebrow } from "@/components/ds/text";
import {
  EMPTY_FORM,
  hasRequired,
  toPayload,
  type PreferencesForm,
} from "@/lib/onboarding/form";

/**
 * First-run setup. Walks the same fields as the settings page — they live in
 * PreferenceFields — one group per step, with a review before saving.
 */
const STEPS = [...FIELD_GROUPS.map((g) => g.title), "Review"];
const REVIEW_STEP = STEPS.length - 1;

export default function OnboardingPage() {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<PreferencesForm>(EMPTY_FORM);

  function set<K extends keyof PreferencesForm>(key: K, value: PreferencesForm[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  /** Gate only the steps carrying required fields; the rest are all optional. */
  function canAdvance(): boolean {
    if (step === 0) return !!form.primaryGoal && !!form.experienceLevel;
    if (step === 1) return hasRequired(form);
    return true;
  }

  async function handleSubmit() {
    setSaving(true);
    setError(null);

    const res = await fetch("/api/onboarding", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(toPayload(form)),
    });

    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error || "Could not save your preferences. Please try again.");
      setSaving(false);
      return;
    }
    router.push("/today");
  }

  const ActiveGroup = step < REVIEW_STEP ? FIELD_GROUPS[step].Component : null;

  return (
    <div style={{ minHeight: "100dvh", background: "var(--color-bg-canvas)", fontFamily: "var(--font-body)" }}>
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
              {/* Five columns at 320px is ~54px each — multi-word labels like
                  "Schedule & equipment" can't fit on one line at any text
                  size that still clears the 12px floor, so this tightens the
                  tracking (rather than the default --text-eyebrow-tracking,
                  2px/char) to keep the inevitable wrap to two lines instead
                  of three, not to force a single line. */}
              <div style={{ ...eyebrow, letterSpacing: "0.5px", color: i === step ? "var(--color-text-primary)" : "var(--color-text-muted)", marginTop: "6px", textAlign: "center" }}>
                {s.toUpperCase()}
              </div>
            </div>
          ))}
        </div>

        {error && <Notice tone="danger">{error}</Notice>}

        <Card padding="var(--space-4)">
          {ActiveGroup ? <ActiveGroup form={form} set={set} /> : <Review form={form} />}
        </Card>

        <div style={{ display: "flex", justifyContent: "space-between", marginTop: "var(--space-4)" }}>
          <Button variant="outline" disabled={step === 0 || saving} onClick={() => setStep((s) => Math.max(0, s - 1))}>
            Back
          </Button>
          {step < REVIEW_STEP ? (
            <Button variant="primary" disabled={!canAdvance()} onClick={() => setStep((s) => s + 1)}>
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

/** Final step: everything captured, in one readable list. */
function Review({ form }: { form: PreferencesForm }) {
  const library = useLibrary();
  const nameById = new Map((library ?? []).map((l) => [l.id, l.name]));
  const label = (v: string) => LABELS[v] ?? v;
  const list = (vs: string[]) => vs.map(label).join(", ") || "—";
  const listNames = (ids: string[]) => ids.map((id) => nameById.get(id) ?? id).join(", ") || "—";

  const rows: [string, string][] = [
    ["Goal", label(form.primaryGoal)],
    ["Experience", label(form.experienceLevel)],
    ["Sessions / week", String(form.daysPerWeek)],
    ["Session length", `${form.sessionLengthMin} min`],
    ["Equipment", label(form.equipment)],
    ...(form.equipment === "home" ? ([["Home equipment", list(form.homeEquipment)]] as [string, string][]) : []),
    ["Usual exercise types", list(form.trainingTypes)],
    ["Focus", list(form.focusMuscleGroups)],
    ["Qualities", list(form.trainingQualities)],
    ["Improve", form.improvementFocus || "—"],
    ["Rep range", form.repRangeStyle ? label(form.repRangeStyle) : "—"],
    ["Core lifts", list(form.coreLifts)],
    ["Loves", form.preferredExercises || "—"],
    ["Avoids", listNames(form.avoidedExerciseIds)],
    ["Current injuries", form.injuries || "—"],
    ["Past injuries", form.pastInjuries || "—"],
    ["Health conditions", form.healthConditions || "—"],
    ["Constraints", form.constraints || "—"],
    ["Sex", form.sex ? label(form.sex) : "—"],
    ["Age", form.ageYears || "—"],
    ["Bodyweight", form.bodyweightKg ? `${form.bodyweightKg} kg` : "—"],
  ];

  return (
    <div style={{ fontSize: "var(--text-body-sm-size)", color: "var(--color-text-secondary)", lineHeight: 1.8 }}>
      {rows.map(([k, v]) => (
        <div key={k} style={{ display: "flex", justifyContent: "space-between", borderBottom: "var(--border-hairline)", padding: "6px 0", gap: "var(--space-3)" }}>
          <span style={{ color: "var(--color-text-muted)" }}>{k}</span>
          <span style={{ color: "var(--color-text-primary)", fontWeight: 500, textAlign: "right", maxWidth: "60%" }}>{v}</span>
        </div>
      ))}
    </div>
  );
}

"use client";

import type React from "react";
import {
  PRIMARY_GOALS,
  EXPERIENCE_LEVELS,
  EQUIPMENT_OPTIONS,
  REP_RANGE_STYLES,
  MUSCLE_GROUPS,
  TRAINING_QUALITIES,
  HOME_EQUIPMENT,
  CORE_LIFT_PATTERNS,
  SEXES,
  LABELS,
} from "@/lib/onboarding/schema";
import { TRAINING_TYPE_IDS } from "@/lib/programs/training-types";
import { toggleIn, type PreferencesForm } from "@/lib/onboarding/form";
import { field, textarea } from "@/components/ds/text";
import { ExercisePicker } from "@/components/app/ExercisePicker";

/**
 * The training-preferences fields, defined once and rendered by both the
 * onboarding wizard and the settings tabs. Previously each page carried its own
 * copy of all seventeen — 14 with byte-identical labels — so a wording or
 * option change had to be made twice and regularly wasn't.
 *
 * Grouped to match how both surfaces already chunk them: goals, schedule,
 * focus, health. The wizard shows one group per step; settings shows one per
 * tab. Neither owns the field definitions any more.
 */

export type FieldGroupProps = {
  form: PreferencesForm;
  /** Set a single field. */
  set: <K extends keyof PreferencesForm>(key: K, value: PreferencesForm[K]) => void;
};

/* ---------------------------------------------------------------- *
 * Primitives
 * ---------------------------------------------------------------- */

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  /** A short clarifying line under the label — e.g. distinguishing two
   *  similarly-worded fields (exercise types vs. training qualities). */
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div style={{ marginBottom: "var(--gap-section)", flex: 1 }}>
      <label
        style={{
          display: "block",
          fontFamily: "var(--font-body)",
          fontSize: "var(--text-label-size)",
          fontWeight: 600,
          color: "var(--color-text-primary)",
          marginBottom: hint ? "2px" : "var(--gap-inline)",
        }}
      >
        {label}
      </label>
      {hint && (
        <p style={{ fontSize: "var(--text-body-sm-size)", color: "var(--color-text-muted)", margin: "0 0 var(--gap-inline)" }}>
          {hint}
        </p>
      )}
      {children}
    </div>
  );
}

/**
 * Pill selector. Selected is a solid Ochre fill with Ironbark text — the same
 * pairing the Tag component uses for its ochre tone.
 */
export function chip(active: boolean): React.CSSProperties {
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

/** Single-choice pill row. */
export function Choices({
  options,
  value,
  onPick,
}: {
  options: readonly string[];
  value: string;
  onPick: (v: string) => void;
}) {
  return (
    <div style={pillRow}>
      {options.map((o) => (
        <button key={o} type="button" onClick={() => onPick(o)} aria-pressed={value === o} style={chip(value === o)}>
          {LABELS[o] ?? o}
        </button>
      ))}
    </div>
  );
}

/** Multi-choice pill row. */
function MultiChoices({
  options,
  selected,
  onToggle,
}: {
  options: readonly string[];
  selected: string[];
  onToggle: (v: string) => void;
}) {
  return (
    <div style={pillRow}>
      {options.map((o) => (
        <button
          key={o}
          type="button"
          onClick={() => onToggle(o)}
          aria-pressed={selected.includes(o)}
          style={chip(selected.includes(o))}
        >
          {LABELS[o] ?? o}
        </button>
      ))}
    </div>
  );
}

/* ---------------------------------------------------------------- *
 * Groups
 * ---------------------------------------------------------------- */

export function GoalsFields({ form, set }: FieldGroupProps) {
  return (
    <>
      <Field label="What's your primary goal?">
        <Choices options={PRIMARY_GOALS} value={form.primaryGoal} onPick={(v) => set("primaryGoal", v)} />
      </Field>
      <Field label="How would you describe your experience?">
        <Choices options={EXPERIENCE_LEVELS} value={form.experienceLevel} onPick={(v) => set("experienceLevel", v)} />
      </Field>
      <Field label="Qualities to develop (optional)" hint="What you want to improve — not the kind of session you do (that's under Schedule & equipment).">
        <MultiChoices
          options={TRAINING_QUALITIES}
          selected={form.trainingQualities}
          onToggle={(v) => set("trainingQualities", toggleIn(form.trainingQualities, v))}
        />
      </Field>
      <Field label="Anything specific you want to improve? (optional)">
        <textarea
          value={form.improvementFocus}
          onChange={(e) => set("improvementFocus", e.target.value)}
          placeholder="e.g. touch my toes, run 5k without stopping, stronger overhead press"
          style={textarea}
        />
      </Field>
    </>
  );
}

export function ScheduleFields({ form, set }: FieldGroupProps) {
  return (
    <>
      <Field label={`Sessions per week you can train: ${form.daysPerWeek}`}>
        <input
          type="range"
          min={1}
          max={7}
          value={form.daysPerWeek}
          onChange={(e) => set("daysPerWeek", Number(e.target.value))}
          style={range}
        />
      </Field>
      <Field label="Usual exercise types" hint="What kind of session you do — Weights, HIIT, Cardio, Yoga, Pilates, Mobility or Plyometrics. You can still pick different types for a single program.">
        <MultiChoices
          options={TRAINING_TYPE_IDS}
          selected={form.trainingTypes}
          onToggle={(v) => set("trainingTypes", toggleIn(form.trainingTypes, v))}
        />
      </Field>
      <Field label={`Typical session length: ${form.sessionLengthMin} min`}>
        <input
          type="range"
          min={15}
          max={120}
          step={15}
          value={form.sessionLengthMin}
          onChange={(e) => set("sessionLengthMin", Number(e.target.value))}
          style={range}
        />
      </Field>
      <Field label="What equipment do you have?">
        <Choices options={EQUIPMENT_OPTIONS} value={form.equipment} onPick={(v) => set("equipment", v)} />
      </Field>
      {form.equipment === "home" && (
        <Field label="What's in your home gym? (select all that apply)">
          <MultiChoices
            options={HOME_EQUIPMENT}
            selected={form.homeEquipment}
            onToggle={(v) => set("homeEquipment", toggleIn(form.homeEquipment, v))}
          />
        </Field>
      )}
    </>
  );
}

export function FocusFields({ form, set }: FieldGroupProps) {
  return (
    <>
      <Field label="Muscle groups to emphasise (optional)">
        <MultiChoices
          options={MUSCLE_GROUPS}
          selected={form.focusMuscleGroups}
          onToggle={(v) => set("focusMuscleGroups", toggleIn(form.focusMuscleGroups, v))}
        />
      </Field>
      <Field label="Preferred rep range (optional)">
        {/* Re-picking the current value clears it — these are all optional. */}
        <Choices
          options={REP_RANGE_STYLES}
          value={form.repRangeStyle}
          onPick={(v) => set("repRangeStyle", v === form.repRangeStyle ? "" : v)}
        />
      </Field>
      <Field label="Core lifts to prioritise (optional)">
        {/* Athlete-chosen, not a fixed default — the AI Coach anchors the
            block on exactly these patterns when set, and otherwise picks
            exercises from the general goal/focus rules with no forced
            anchor. See src/lib/coaching/methodology.ts's "KEY LIFTS". */}
        <MultiChoices
          options={CORE_LIFT_PATTERNS}
          selected={form.coreLifts}
          onToggle={(v) => set("coreLifts", toggleIn(form.coreLifts, v))}
        />
      </Field>
      <Field label="Exercises you love (optional)">
        <textarea
          value={form.preferredExercises}
          onChange={(e) => set("preferredExercises", e.target.value)}
          placeholder="e.g. back squat, pull-ups"
          style={textarea}
        />
      </Field>
      <Field label="Exercises to avoid (optional)">
        <ExercisePicker
          selectedIds={form.avoidedExerciseIds}
          onChange={(ids) => set("avoidedExerciseIds", ids)}
        />
      </Field>
    </>
  );
}

export function HealthFields({ form, set }: FieldGroupProps) {
  return (
    <>
      <Field label="Current injuries or movements to avoid (optional)">
        <textarea
          value={form.injuries}
          onChange={(e) => set("injuries", e.target.value)}
          placeholder="e.g. left shoulder impingement — no heavy pressing"
          style={textarea}
        />
      </Field>
      <Field label="Past injuries or surgeries (optional)">
        <textarea
          value={form.pastInjuries}
          onChange={(e) => set("pastInjuries", e.target.value)}
          placeholder="e.g. ACL reconstruction 2021, healed"
          style={textarea}
        />
      </Field>
      <Field label="Health conditions (optional)">
        <textarea
          value={form.healthConditions}
          onChange={(e) => set("healthConditions", e.target.value)}
          placeholder="e.g. asthma, high blood pressure"
          style={textarea}
        />
      </Field>
      <Field label="Other constraints (optional)">
        <textarea
          value={form.constraints}
          onChange={(e) => set("constraints", e.target.value)}
          placeholder="e.g. travel often, prefer dumbbell-only on weeks away"
          style={textarea}
        />
      </Field>
      <Field label="Sex (optional — shapes volume, rest and loading)">
        <Choices options={SEXES} value={form.sex} onPick={(v) => set("sex", v === form.sex ? "" : v)} />
      </Field>
      <div style={{ display: "flex", gap: "12px" }}>
        <Field label="Age (optional)">
          <input
            type="number"
            value={form.ageYears}
            onChange={(e) => set("ageYears", e.target.value)}
            placeholder="years"
            style={field}
          />
        </Field>
        <Field label="Bodyweight (optional)">
          <input
            type="number"
            value={form.bodyweightKg}
            onChange={(e) => set("bodyweightKg", e.target.value)}
            placeholder="kg"
            style={field}
          />
        </Field>
      </div>
    </>
  );
}

/** The four groups in the order both surfaces present them. */
export const FIELD_GROUPS = [
  { title: "Goals", Component: GoalsFields },
  { title: "Schedule & equipment", Component: ScheduleFields },
  { title: "Focus", Component: FocusFields },
  { title: "Health & injuries", Component: HealthFields },
] as const;

const pillRow: React.CSSProperties = { display: "flex", flexWrap: "wrap", gap: "var(--space-2)" };
const range: React.CSSProperties = { width: "100%", accentColor: "var(--color-brand-primary)" };

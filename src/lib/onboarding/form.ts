/**
 * The training-preferences form, shared by onboarding (a wizard) and settings
 * (tabs). Both collect the same 19 fields and POST the same payload to
 * /api/onboarding; only the chrome around them differs.
 *
 * Everything here is pure so it can be unit tested without rendering: the two
 * places that used to build this payload by hand had already drifted apart in
 * small ways, which is exactly the sort of bug a shared, tested function stops.
 */

/** Form state. Every field is a string or string[] because it's bound to inputs. */
export type PreferencesForm = {
  primaryGoal: string;
  experienceLevel: string;
  daysPerWeek: number;
  sessionLengthMin: number;
  equipment: string;
  homeEquipment: string[];
  focusMuscleGroups: string[];
  trainingQualities: string[];
  /** Usual exercise types — what KIND of session, not what quality to
   *  improve (trainingQualities above). See docs/program-creation.md. */
  trainingTypes: string[];
  improvementFocus: string;
  preferredExercises: string;
  avoidedExerciseIds: string[];
  coreLifts: string[];
  repRangeStyle: string;
  injuries: string;
  pastInjuries: string;
  healthConditions: string;
  constraints: string;
  sex: string;
  ageYears: string;
  bodyweightKg: string;
};

/** What /api/onboarding accepts — nullable, numeric where the form is textual. */
export type PreferencesPayload = {
  primaryGoal: string;
  experienceLevel: string;
  daysPerWeek: number;
  sessionLengthMin: number;
  equipment: string;
  homeEquipment: string[];
  focusMuscleGroups: string[];
  trainingQualities: string[];
  trainingTypes: string[];
  improvementFocus: string | null;
  preferredExercises: string | null;
  avoidedExerciseIds: string[];
  coreLifts: string[];
  repRangeStyle: string | null;
  injuries: string | null;
  pastInjuries: string | null;
  healthConditions: string | null;
  constraints: string | null;
  sex: string | null;
  ageYears: number | null;
  bodyweightKg: number | null;
};

/** A stored UserPreferences row, as the API returns it. */
export type StoredPreferences = Partial<
  Record<keyof PreferencesForm, unknown>
> | null | undefined;

export const EMPTY_FORM: PreferencesForm = {
  primaryGoal: "",
  experienceLevel: "",
  daysPerWeek: 3,
  sessionLengthMin: 60,
  equipment: "",
  homeEquipment: [],
  focusMuscleGroups: [],
  trainingQualities: [],
  trainingTypes: [],
  improvementFocus: "",
  preferredExercises: "",
  avoidedExerciseIds: [],
  coreLifts: [],
  repRangeStyle: "",
  injuries: "",
  pastInjuries: "",
  healthConditions: "",
  constraints: "",
  sex: "",
  ageYears: "",
  bodyweightKg: "",
};

const TEXT_FIELDS = [
  "primaryGoal", "experienceLevel", "equipment", "improvementFocus",
  "preferredExercises", "repRangeStyle", "injuries",
  "pastInjuries", "healthConditions", "constraints", "sex",
] as const;

const LIST_FIELDS = ["homeEquipment", "focusMuscleGroups", "trainingQualities", "trainingTypes", "avoidedExerciseIds", "coreLifts"] as const;

/** Hydrate the form from a stored row, falling back to defaults for anything absent. */
export function fromStored(stored: StoredPreferences): PreferencesForm {
  if (!stored) return { ...EMPTY_FORM };
  const form = { ...EMPTY_FORM };

  for (const key of TEXT_FIELDS) {
    const v = stored[key];
    if (typeof v === "string") form[key] = v;
  }
  for (const key of LIST_FIELDS) {
    const v = stored[key];
    if (Array.isArray(v)) form[key] = v.filter((x): x is string => typeof x === "string");
  }
  if (typeof stored.daysPerWeek === "number") form.daysPerWeek = stored.daysPerWeek;
  if (typeof stored.sessionLengthMin === "number") form.sessionLengthMin = stored.sessionLengthMin;
  // Numerics arrive as numbers but are edited as text.
  if (stored.ageYears != null) form.ageYears = String(stored.ageYears);
  if (stored.bodyweightKg != null) form.bodyweightKg = String(stored.bodyweightKg);

  return form;
}

/** Blank optional text becomes null, so the API stores absence rather than "". */
function orNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

/** Build the API payload. */
export function toPayload(form: PreferencesForm): PreferencesPayload {
  return {
    primaryGoal: form.primaryGoal,
    experienceLevel: form.experienceLevel,
    daysPerWeek: form.daysPerWeek,
    sessionLengthMin: form.sessionLengthMin,
    equipment: form.equipment,
    // Home kit is meaningless unless they train at home — don't persist stale
    // selections from a previous answer.
    homeEquipment: form.equipment === "home" ? form.homeEquipment : [],
    focusMuscleGroups: form.focusMuscleGroups,
    trainingQualities: form.trainingQualities,
    trainingTypes: form.trainingTypes,
    improvementFocus: orNull(form.improvementFocus),
    preferredExercises: orNull(form.preferredExercises),
    avoidedExerciseIds: form.avoidedExerciseIds,
    coreLifts: form.coreLifts,
    repRangeStyle: form.repRangeStyle || null,
    injuries: orNull(form.injuries),
    pastInjuries: orNull(form.pastInjuries),
    healthConditions: orNull(form.healthConditions),
    constraints: orNull(form.constraints),
    sex: form.sex || null,
    ageYears: form.ageYears ? Number(form.ageYears) : null,
    bodyweightKg: form.bodyweightKg ? Number(form.bodyweightKg) : null,
  };
}

/** Add or remove a value from a multi-select list. */
export function toggleIn(list: string[], value: string): string[] {
  return list.includes(value) ? list.filter((x) => x !== value) : [...list, value];
}

/** The minimum the AI coach needs to design anything. */
export function hasRequired(form: PreferencesForm): boolean {
  return (
    !!form.primaryGoal &&
    !!form.experienceLevel &&
    !!form.equipment &&
    form.daysPerWeek >= 1 &&
    form.sessionLengthMin >= 15
  );
}

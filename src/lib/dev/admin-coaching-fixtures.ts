/**
 * Admin UI Step 2 (docs/admin-ui.md): invented coaching data for the admin
 * coaching dev previews — one athlete with saved usual exercise types, one
 * with none (shows "Weights (default)").
 */

export const DEV_ATHLETES = [
  {
    userId: "user_with_types", email: "yoga.athlete@example.com", sex: "female", ageYears: 29,
    ageBand: "adult", deloadCadence: "every 5th week", daysPerWeek: 4, sessionLengthMin: 60,
    equipment: "full_gym", experienceLevel: "intermediate", primaryGoal: "general",
    trainingTypes: ["weights", "yoga"],
    hasInjuries: false, hasHealthConditions: false, hasStandingBrief: true,
  },
  {
    userId: "user_no_types", email: "new.athlete@example.com", sex: "male", ageYears: 41,
    ageBand: "adult", deloadCadence: "every 4th week", daysPerWeek: 3, sessionLengthMin: 45,
    equipment: "home", experienceLevel: "beginner", primaryGoal: "strength",
    trainingTypes: null,
    hasInjuries: true, hasHealthConditions: false, hasStandingBrief: false,
  },
];

export const DEV_METHODOLOGY_SECTIONS = [
  { title: "TRAINING TYPES AND SESSION COUNT", body: "The request carries exactly ONE session count…" },
  { title: "PROGRESSIVE OVERLOAD", body: "Weights sessions add load or reps week to week…" },
];

export const DEV_ATHLETE_DETAIL = {
  userId: "user_no_types",
  email: "new.athlete@example.com",
  hasPreferences: true,
  resolved: {
    sex: "male", ageYears: 41, ageBand: "adult", deloadCadence: "every 4th week",
    experienceLevel: "beginner", primaryGoal: "strength", daysPerWeek: 3, sessionLengthMin: 45,
    equipment: "home", homeEquipment: ["dumbbells"], repRangeStyle: "moderate",
    focusMuscleGroups: [], trainingQualities: [], improvementFocus: null, bodyweightKg: null,
    coreLifts: [], trainingTypes: null,
  },
  overrides: {
    injuries: "Left shoulder impingement", pastInjuries: null, healthConditions: null,
    avoidedExercises: null, avoidedExerciseNames: [], preferredExercises: null, constraints: null,
  },
  blocks: [],
};

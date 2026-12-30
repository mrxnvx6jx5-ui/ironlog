// What LibraryExercise.equipment values an athlete's saved equipment
// preference unlocks. Pure and isomorphic so it has exactly one definition:
// /api/ai uses it to filter the catalogue sent to the model, and the New
// program screen (docs/program-creation.md Step 3) uses the SAME rule
// client-side to tell an athlete which training types have too few
// exercises for their equipment before they pay for a generation.

// Maps a user's home-gym items (UserPreferences.homeEquipment) to the
// LibraryExercise.equipment categories they unlock. Items that only *enable*
// barbell/dumbbell work (bench, rack) or have no library equipment category
// (jump rope, foam roller) map to nothing — bodyweight is always available.
export const HOME_EQUIPMENT_TO_LIBRARY: Record<string, string[]> = {
  // A loaded barbell setup covers the whole bar family (plus plates); trap/EZ
  // bars are the same movement class. Smith and selectorised machines are NOT
  // included — those stay full-gym only.
  barbell: ["barbell", "trapbar", "ezbar", "ez_bar", "plate"],
  dumbbells: ["dumbbell"],
  kettlebells: ["kettlebell"],
  resistance_bands: ["bands"],
  cable_machine: ["cable"],
};

export type EquipmentPrefs = {
  equipment?: string | null;
  homeEquipment?: string[] | null;
} | null;

/**
 * The set of LibraryExercise.equipment values the athlete can train with, or
 * `null` when no filtering should apply (full gym, or unknown preferences).
 * Bodyweight is always included; exercises with a null equipment value (e.g.
 * mobility/cardio) are never filtered out (handled by the caller).
 */
export function allowedEquipment(prefs: EquipmentPrefs): Set<string> | null {
  if (!prefs || !prefs.equipment || prefs.equipment === "full_gym") return null;
  const allowed = new Set<string>(["bodyweight"]);
  if (prefs.equipment === "home") {
    for (const item of prefs.homeEquipment ?? []) {
      for (const libEq of HOME_EQUIPMENT_TO_LIBRARY[item] ?? []) allowed.add(libEq);
    }
  }
  // "minimal" → bodyweight only (already in the set).
  return allowed;
}

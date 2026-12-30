import { trainingTypeLabel, type TrainingTypeId } from "@/lib/programs/training-types";

/**
 * docs/admin-ui.md: "If none are saved, show 'Weights (default)'" — the exact
 * fallback the generator itself applies (src/app/api/ai/route.ts's
 * resolveTrainingTypes) when an athlete has never chosen any, shown here
 * rather than left for an admin to infer from an empty list. Shared by the
 * coaching list and the per-athlete detail screen so the wording can't drift.
 */
export function usualTypesLabel(ids: unknown): string {
  if (!Array.isArray(ids) || ids.length === 0) return "Weights (default)";
  return ids.map((id) => trainingTypeLabel(id as TrainingTypeId)).join(", ");
}

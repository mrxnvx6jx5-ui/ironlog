import { qualifyingTypesFor } from "@/lib/programs/training-types";

/**
 * One rule for "what a library exercise looks like to the admin screens" —
 * shared by the list GET, the single-exercise GET and the PATCH refetch, so
 * the shape (and the status/types derivation) is never written twice.
 */

export const LIBRARY_SELECT =
  "id, name, category, muscleGroup, equipment, instructions, videoUrl, isActive, isArchived, source, legacyName, disciplines, createdAt, content:ExerciseContent(cues, commonMistake), animation:ExerciseAnimation(id)";

export type LibraryRow = {
  id: string;
  name: string;
  category: string;
  muscleGroup: string;
  equipment: string | null;
  instructions: string;
  videoUrl: string | null;
  isActive: boolean;
  isArchived: boolean;
  source: string | null;
  legacyName: string | null;
  disciplines: string[] | null;
  createdAt: string;
  content: { cues: string[]; commonMistake: string } | null;
  animation: { id: string } | null;
};

/** docs/admin-ui.md: one status per exercise — "Active" used to ignore
 *  isArchived entirely (finding #2), showing an archived exercise as
 *  available when neither the AI nor an athlete can actually use it. */
export function statusOf(row: Pick<LibraryRow, "isActive" | "isArchived">): "available" | "inactive" | "archived" {
  if (row.isArchived) return "archived";
  return row.isActive ? "available" : "inactive";
}

/** The shape every admin library read returns, derived from one `LIBRARY_SELECT` row. */
export function shapeLibraryRow(row: LibraryRow) {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    muscleGroup: row.muscleGroup,
    equipment: row.equipment,
    instructions: row.instructions,
    videoUrl: row.videoUrl,
    isActive: row.isActive,
    isArchived: row.isArchived,
    createdAt: row.createdAt,
    // Derived, never stored — one rule, from training-types.ts, not
    // reimplemented here (docs/admin-ui.md: "Don't write a second rule").
    status: statusOf(row),
    types: qualifyingTypesFor({ category: row.category, equipment: row.equipment, disciplines: row.disciplines }),
    disciplines: row.disciplines ?? [],
    source: row.source,
    // The exercise overhaul's "become" rewrite (docs/exercise-overhaul.md)
    // overwrote name in place; this is what it overwrote.
    previousName: row.legacyName,
    // Cues are what athletes actually see when present (see log/page.tsx) —
    // editable in the admin form precisely because of that.
    cues: row.content?.cues ?? null,
    commonMistake: row.content?.commonMistake ?? null,
    hasArtwork: !!row.animation,
  };
}

export type ShapedLibraryExercise = ReturnType<typeof shapeLibraryRow>;

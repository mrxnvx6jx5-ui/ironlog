"use client";

import { useEffect, useState } from "react";

export type LibraryExerciseOption = {
  id: string;
  name: string;
  category: string;
  muscleGroup: string;
  equipment: string | null;
  disciplines?: string[] | null;
};

/**
 * The active exercise library (/api/library), fetched once per mount.
 * Shared by anything that needs to search or resolve it by id — the
 * "exercises to avoid" picker (ExercisePicker.tsx) and the onboarding
 * review step, which has to show a chosen id as a name, not a bare UUID.
 *
 * null while loading, [] on a failed fetch (never surfaces a raw error to
 * these call sites — an empty picker/unresolved name is the right failure
 * mode here, not a blocking error).
 */
export function useLibrary(): LibraryExerciseOption[] | null {
  const [library, setLibrary] = useState<LibraryExerciseOption[] | null>(null);
  useEffect(() => {
    fetch("/api/library")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => setLibrary(data?.exercises ?? []))
      .catch(() => setLibrary([]));
  }, []);
  return library;
}

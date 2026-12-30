import { qualifyingTypesFor } from "@/lib/programs/training-types";

/**
 * Short handles for the exercise catalogue sent to the model.
 *
 * The catalogue is the largest thing in the prompt — one line per active
 * library exercise — and it used to lead each line with the row's UUID so the
 * model could echo it back. At 834 exercises that was ~30,000 characters of
 * identifier, about 45% of the catalogue and ~8,300 tokens, spent so the model
 * could copy a string it cannot otherwise use.
 *
 * A UUID is only needed at the database boundary. Inside one request the model
 * just needs a token that unambiguously names a row, so it gets "E1".."EN" and
 * the real ids are restored server-side before anything is validated or stored.
 *
 * This does NOT weaken the closed-vocabulary guarantee. A handle that doesn't
 * resolve stays unresolved rather than being guessed at, so it fails the
 * existing validIds check downstream and the whole generation is rejected —
 * the same outcome as a fabricated UUID, which is what the model used to have
 * to invent in order to go outside the library.
 */

/** The library columns the catalogue needs. `category`/`disciplines` drive
 *  the type label on each line (see src/lib/programs/training-types.ts) —
 *  docs/program-creation.md's "Add a short type label to each line". */
export type CatalogueRow = {
  id: string;
  name: string;
  muscleGroup?: string | null;
  equipment?: string | null;
  category: string;
  disciplines?: string[] | null;
};

export type Catalogue = {
  /** The block pasted into the system prompt, one exercise per line. */
  text: string;
  /** Handle ("E42") -> real library UUID. */
  idForHandle: Map<string, string>;
};

/** Handles are 1-based so the list reads like the catalogue it describes. */
export function handleFor(index: number): string {
  return `E${index + 1}`;
}

/**
 * Render the catalogue with short handles.
 *
 * Order is the caller's — the same order that produced the handles must be the
 * one the athlete's equipment filter produced, or handles would point at
 * different rows between the prompt and the resolution step. Both come from
 * `effectiveLibrary` in the route, in one pass, for that reason.
 */
export function buildCatalogue(rows: CatalogueRow[]): Catalogue {
  const idForHandle = new Map<string, string>();
  const lines: string[] = [];

  rows.forEach((row, i) => {
    const handle = handleFor(i);
    idForHandle.set(handle, row.id);
    const types = qualifyingTypesFor(row).join(",") || "-";
    lines.push(`${handle} | ${row.name} [${row.muscleGroup ?? "-"} / ${row.equipment ?? "-"}] (${types})`);
  });

  return { text: lines.join("\n"), idForHandle };
}

/**
 * Turn whatever the model wrote back into a real library id.
 *
 * Tolerant of case and surrounding whitespace, because a model that has been
 * asked for "E42" will occasionally produce "e42" or " E42 " and rejecting a
 * whole block over that would be a poor trade. Anything else is returned
 * unchanged so the caller's library check is what decides its fate — this
 * function never invents an id.
 */
export function resolveExerciseId(raw: string, idForHandle: Map<string, string>): string {
  const trimmed = String(raw ?? "").trim();
  return idForHandle.get(trimmed.toUpperCase()) ?? trimmed;
}

/** The shape this module rewrites: any program with nested section exercises. */
type WithExercises = {
  sessions: Array<{
    sections: Array<{ exercises: Array<{ libraryExerciseId: string }> }>;
  }>;
};

/**
 * Replace every handle in a parsed program with its real library id.
 *
 * Returns a new object; the parsed input is left alone so the raw model output
 * stays available for the rejection log.
 */
export function resolveProgramHandles<T extends WithExercises>(
  program: T,
  idForHandle: Map<string, string>,
): T {
  return {
    ...program,
    sessions: program.sessions.map((session) => ({
      ...session,
      sections: session.sections.map((section) => ({
        ...section,
        exercises: section.exercises.map((exercise) => ({
          ...exercise,
          libraryExerciseId: resolveExerciseId(exercise.libraryExerciseId, idForHandle),
        })),
      })),
    })),
  };
}

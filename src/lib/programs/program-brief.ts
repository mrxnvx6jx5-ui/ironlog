/**
 * Reduce the athlete's current program to the shape the generation prompt
 * actually needs.
 *
 * The route used to pass `Session(*, exercises:Exercise(*))` through untouched,
 * so every column reached the model: row UUIDs, userId, programId, sessionId,
 * sectionId, libraryExerciseId, createdAt, ephemeral. None of it is usable by
 * the model — it can't dereference an id — and all of it is uncached input
 * billed on every request, with internal identifiers going to a third party for
 * no benefit.
 *
 * What the model needs from the last block is what was trained, how much of it,
 * and in what order, so the next block varies rather than reprints. That is
 * name, sets, reps, prescribed load, role and ordering.
 *
 * Null-tolerant throughout, matching buildStrengthSummary: a partial join
 * degrades to a thinner brief rather than failing generation.
 */

/** An Exercise row as selected by the AI route. */
export type ProgramExerciseRow = {
  name?: string | null;
  role?: string | null;
  sets?: number | null;
  reps?: string | null;
  loadTarget?: number | null;
  order?: number | null;
  /** Read only to exclude these; never forwarded to the model. */
  ephemeral?: boolean | null;
};

/** A Session row with its exercises joined. */
export type ProgramSessionRow = {
  name?: string | null;
  dayOfWeek?: number | null;
  order?: number | null;
  exercises?: ProgramExerciseRow[] | null;
};

export type ProgramRow = {
  name?: string | null;
  goal?: string | null;
  sessions?: ProgramSessionRow[] | null;
} | null | undefined;

/** One exercise, as it appears in the prompt. Keys omitted when absent. */
export type BriefExercise = {
  name: string;
  role?: string;
  sets?: number;
  reps?: string;
  loadTarget?: number;
};

export type BriefSession = {
  name: string;
  dayOfWeek?: number;
  exercises: BriefExercise[];
};

export type ProgramBrief = {
  name: string | null;
  goal: string | null;
  sessions: BriefSession[];
};

/** Sort by `order`, treating a missing value as last rather than as 0. */
function byOrder(a: { order?: number | null }, b: { order?: number | null }): number {
  const x = typeof a.order === "number" ? a.order : Number.MAX_SAFE_INTEGER;
  const y = typeof b.order === "number" ? b.order : Number.MAX_SAFE_INTEGER;
  return x - y;
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

function projectExercise(row: ProgramExerciseRow): BriefExercise | null {
  const name = text(row?.name);
  // An exercise with no name tells the model nothing it can act on.
  if (!name) return null;

  const brief: BriefExercise = { name };
  if (typeof row.sets === "number") brief.sets = row.sets;

  const reps = text(row.reps);
  if (reps) brief.reps = reps;

  const role = text(row.role);
  if (role) brief.role = role;

  // 0 is not a meaningful prescribed load; treat it as absent.
  if (typeof row.loadTarget === "number" && row.loadTarget > 0) brief.loadTarget = row.loadTarget;

  return brief;
}

/**
 * Project a program row into the prompt brief, or null when there is nothing
 * useful to say about it.
 *
 * Ordering is carried by array position rather than an `order` field — the
 * sequence is the information, and repeating it as a number per row is one more
 * token per exercise for something the ordering already conveys.
 */
export function buildProgramBrief(program: ProgramRow): ProgramBrief | null {
  if (!program) return null;

  const sessions = (program.sessions ?? [])
    .filter((s): s is ProgramSessionRow => Boolean(s))
    .slice()
    .sort(byOrder)
    .map((session): BriefSession | null => {
      const name = text(session.name);
      if (!name) return null;

      const exercises = (session.exercises ?? [])
        .filter((e): e is ProgramExerciseRow => Boolean(e))
        // Mid-workout additions log today but aren't part of the template, so
        // they'd misrepresent the block the model is being asked to follow on
        // from. The read routes filter them the same way.
        .filter((e) => !e.ephemeral)
        .slice()
        .sort(byOrder)
        .map(projectExercise)
        .filter((e): e is BriefExercise => e !== null);

      const brief: BriefSession = { name, exercises };
      if (typeof session.dayOfWeek === "number") brief.dayOfWeek = session.dayOfWeek;
      return brief;
    })
    .filter((s): s is BriefSession => s !== null);

  const name = text(program.name);
  const goal = text(program.goal);

  // A program with no name, no goal and no sessions carries no signal — send
  // null so the prompt reads "no current program" rather than an empty husk.
  if (!name && !goal && sessions.length === 0) return null;

  return { name, goal, sessions };
}

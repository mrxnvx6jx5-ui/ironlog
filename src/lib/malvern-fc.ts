/**
 * The shared Malvern FC session — the shape both the member-facing read-only
 * page and the admin editor agree on.
 *
 * Unlike everything else in this app, this content belongs to no one user:
 * it's a group Hamish trains with in person, published weekly (by Hamish, or
 * by asking Claude Code to push it — see scripts/publish-malvern-fc.ts), and
 * every signed-in athlete sees the exact same thing. There is no logging
 * against it and no per-user history — see MalvernFcSession in
 * prisma/schema.prisma for why that keeps this to one row.
 */

export type MalvernFcExercise = {
  name: string;
  /** Free text, not a parsed number — this is a read-only sheet, not something logged against. */
  sets: string;
  reps: string;
  notes: string;
};

export type MalvernFcSection = {
  name: string;
  exercises: MalvernFcExercise[];
};

export type MalvernFcContent = {
  weekLabel: string | null;
  notes: string | null;
  sections: MalvernFcSection[];
  updatedAt: string | null;
};

export const EMPTY_MALVERN_FC: MalvernFcContent = {
  weekLabel: null,
  notes: null,
  sections: [],
  updatedAt: null,
};

/**
 * Whether a local calendar day is Malvern FC's fixed weekly slot — Tuesday
 * evening. A plain day-of-week check, not anything stored: there's no
 * ScheduledSession row for it (see MalvernFcSession's own doc-comment on why
 * this has no per-user schedule to join against), so the calendar pages
 * compute this directly rather than reading it from anywhere.
 */
export function isMalvernFcDay(date: Date): boolean {
  return date.getDay() === 2; // Sun=0 … Tue=2
}

/** Defends against a malformed or legacy `sections` JSON blob rather than throwing. */
export function normaliseMalvernFcSections(raw: unknown): MalvernFcSection[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((s): s is Record<string, unknown> => typeof s === "object" && s !== null)
    .map((s) => ({
      name: typeof s.name === "string" ? s.name : "",
      exercises: Array.isArray(s.exercises)
        ? s.exercises
            .filter((e): e is Record<string, unknown> => typeof e === "object" && e !== null)
            .map((e) => ({
              name: typeof e.name === "string" ? e.name : "",
              sets: typeof e.sets === "string" ? e.sets : "",
              reps: typeof e.reps === "string" ? e.reps : "",
              notes: typeof e.notes === "string" ? e.notes : "",
            }))
        : [],
    }));
}

/**
 * Malvern FC — a group Hamish trains with in person, published weekly (by
 * Hamish, or by asking Claude Code to push it — see
 * scripts/publish-malvern-fc.ts). Two things live side by side:
 *
 * - `MalvernFcSession`: the rich, free-text weekly brief shown on the
 *   dedicated /malvern-fc page — notes, station descriptions, changeover
 *   timing. One row, no per-user anything, same for every athlete who reads
 *   it. The types and helpers below are for this half.
 * - A REAL, shared `Session` (and its `Program`, `WorkoutSection` and
 *   `Exercise` rows) at the fixed ids below, so logging it goes through the
 *   exact same /log flow, timers (RoundTimer for `interval`, AmrapTimer for
 *   `amrap`) and history/PBs as any personal session — see
 *   `Program.isShared` in prisma/schema.prisma for how ownership is relaxed
 *   for it specifically. This half is rebuilt fresh each week by the publish
 *   script rather than edited in place; see that file for why.
 */

import { z } from "zod";

/**
 * The one shared Program and Session every signed-in athlete can log
 * against. Fixed ids rather than looked up by name, so every caller — the
 * publish script, the calendar markers, the dedicated page's "Start"
 * button — points at the same row without a round trip to find it, the same
 * way MalvernFcSession itself uses the fixed id "current".
 */
export const MALVERN_FC_PROGRAM_ID = "eb4c99e2-f415-498a-b695-54e4ae63ddca";
export const MALVERN_FC_SESSION_ID = "15b60966-5a06-49e7-8ebb-b5754ad54dea";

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
 * THE validator for a published week — the one schema every writer of a
 * session JSON imports, rather than each keeping its own copy of these
 * limits. Three call sites: the admin PUT route, the publish script's
 * input check, and scripts/malvern-fc/validate-session.ts's deterministic
 * gate on whatever the generation workflow produced.
 *
 * (Not the same thing as malvernFcRulesConfigSchema in
 * malvern-fc-rules.ts — that validates the STANDING RULES a generation run
 * is given; this validates the WEEK it produces.)
 */
export const malvernFcExerciseSchema = z.object({
  name: z.string().max(100),
  sets: z.string().max(20).default(""),
  reps: z.string().max(40).default(""),
  notes: z.string().max(300).default(""),
});
export const malvernFcSectionSchema = z.object({
  name: z.string().max(60),
  exercises: z.array(malvernFcExerciseSchema).max(20),
});
export const malvernFcContentSchema = z.object({
  weekLabel: z.string().max(80).nullable(),
  notes: z.string().max(2000).nullable(),
  sections: z.array(malvernFcSectionSchema).max(12),
});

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

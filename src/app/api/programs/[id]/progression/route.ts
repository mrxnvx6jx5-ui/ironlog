import { NextResponse } from "next/server";
import { authedRoute, badRequest, serverError } from "@/lib/api-route";
import { progressionFromDescription, weeksForProgram } from "@/lib/programs/week-focus";
import { weeklyPlanFor } from "@/lib/programs/weekly-plan";

/**
 * The programmed progression: what the block's own plan says will happen,
 * week by week, for each exercise the coach wrote a ladder for. Distinct
 * from /api/programs/[id]/summary, which is about what actually happened —
 * this is the plan alone, and works the same for a program that hasn't
 * trained a single session yet as for one long finished, since the plan is
 * text stored on the program itself and never depends on WorkoutLog history.
 *
 * A lift only appears here if the progression prose names it (weeklyPlanFor
 * returns nothing for one it can't confidently match) — in practice the
 * handful of key lifts the coach writes a week-by-week line for, per §12/§13
 * of the program-designer skill. Everything else in the program (warm-ups,
 * accessories with a standing load) simply has no ladder to show.
 */

type ProgramRow = {
  id: string;
  name: string;
  description: string | null;
  isActive: boolean;
  isArchived: boolean;
  completedAt: string | null;
  weekFocus: unknown;
  sessions: Array<{ exercises: Array<{ name: string; ephemeral: boolean | null }> }> | null;
};

export const GET = authedRoute<{ id: string }>(async ({ userId, db, params }) => {
  const { data: program, error } = await db
    .from("Program")
    .select(
      `id, name, description, isActive, isArchived, completedAt, "weekFocus",
       sessions:Session(exercises:Exercise(name, ephemeral))`,
    )
    .eq("id", params.id)
    .eq("userId", userId)
    .maybeSingle();
  if (error) return serverError(error.message);
  // Scoped by userId in the query above, so this is also the wrong-owner
  // case — a 404 either way, same as the rest of the program routes.
  if (!program) return badRequest("Program not found", 404);

  const row = program as unknown as ProgramRow;
  const progression = progressionFromDescription(row.description);
  const weeks = weeksForProgram(row.weekFocus, row.description);
  const totalWeeks = weeks.length > 0 ? Math.max(...weeks.map((w) => w.week)) : null;

  // Every real (non-ephemeral) exercise name in the program, deduplicated —
  // a lift can own the "Main lift" slot in more than one session's template
  // without needing its ladder computed and shown twice.
  const names = Array.from(
    new Set(
      (row.sessions ?? [])
        .flatMap((s) => s.exercises ?? [])
        .filter((e) => !e.ephemeral)
        .map((e) => e.name),
    ),
  );

  const exercises = names
    .map((name) => ({ name, ladder: weeklyPlanFor(name, progression) }))
    .filter((e) => e.ladder.length > 0)
    // Longest-planned lift first — the one with the most weeks written for it
    // is usually the block's actual anchor.
    .sort((a, b) => b.ladder.length - a.ladder.length || a.name.localeCompare(b.name));

  return NextResponse.json({
    programId: row.id,
    programName: row.name,
    totalWeeks,
    exercises,
  });
});
